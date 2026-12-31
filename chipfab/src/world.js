import * as T from 'three';
import { Builder, Dyn, toGeometry, appendAt, beam, chamfer } from './geo.js';
import * as TX from './textures.js';
import { template, live } from './models.js';
import { MACH, ORDER, BAY, ROWS, HALF_D, MAT_X0, MAT_X1, FAB_X0, FAB_X1, NODES, CUST, slotPos, portPos } from './data.js';
const PI = Math.PI, RAIL = 5.15, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t);
const Y0 = BAY.track.x0, Y1 = BAY.hina.x1;

export class World {
  constructor(canvas) {
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1.02; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFShadowMap; r.shadowMap.autoUpdate = false;
    this.scene = new T.Scene(); this.scene.fog = new T.Fog(0xcfe0ea, 95, 260); this.scene.background = new T.Color(0xcfe0ea);
    this.cam = new T.PerspectiveCamera(40, 1, 0.3, 420); this.c = { x: -20, z: 1, y: 1, d: 62, az: 0, el: .8 }; this.g = { ...this.c }; this.time = 0; this.walk = null;
    this.ratio = Math.min(window.devicePixelRatio || 1, 2); this.slow = 0; this.auto = true;
    this.environment(); this.materials(); this.building(); this.outside();
    this.dyn = new Dyn(this.scene, this.dynGeos(), this.dynMats()); this.pads = []; this.lives = new Map(); this.carr = new Map(); this.trucks = []; this.pops = [];
    this.sel = this.dyn.make('pad', 'sel', 0xffb020, { y: .06, on: false }); this.steam = Array.from({ length: 14 }, (_, i) => ({ h: this.dyn.make('flare', 'smoke', 0xffffff), p: i / 14, n: i % 2 })); this.workers = this.makeWorkers();
    this.ray = new T.Raycaster(); this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.r.setPixelRatio(this.ratio); this.r.setSize(w, h, false); this.cam.aspect = w / h; this.cam.fov = w < h ? 54 : 40; this.cam.updateProjectionMatrix(); }

  environment() {
    const e = new T.Scene(), box = (w, h, d, x, y, z, c, i) => { const m = new T.Mesh(new T.BoxGeometry(w, h, d), new T.MeshBasicMaterial({ color: new T.Color(c).multiplyScalar(i), side: T.DoubleSide })); m.position.set(x, y, z); e.add(m); };
    box(40, 24, 40, 0, 8, 0, 0xb9ccd6, .62); box(40, .2, 40, 0, -3.9, 0, 0x8f9896, .5); for (let i = -2; i <= 2; i++) box(3.4, .2, 26, i * 7, 18, 0, 0xffffff, 6.5); box(.2, 9, 22, -19, 6, 0, 0xffe2b8, 2.4); box(.2, 9, 22, 19, 6, 0, 0xc4dcff, 2);  box(24, 3, .2, 0, 7, 19, 0xffffff, 1.7);
    const p = new T.PMREMGenerator(this.r); this.scene.environment = p.fromScene(e, .03).texture; this.scene.environmentIntensity = .58; p.dispose();
    const s = this.sun = new T.DirectionalLight(0xffefd4, 2.35); s.position.set(-38, 70, 46); s.target.position.set(2, 0, 0); s.castShadow = true; const c = s.shadow.camera; c.left = -66; c.right = 66; c.top = 36; c.bottom = -36; c.near = 10; c.far = 170; s.shadow.mapSize.set(4096, 2048); s.shadow.bias = -.0006; s.shadow.normalBias = .05; s.shadow.radius = 2; this.scene.add(s, s.target);
    this.scene.add(new T.HemisphereLight(0xeaf4ff, 0x8a8474, .42));
  }
  // เติมเอฟเฟกต์โซนไฟเหลืองกับเงาใกล้พื้นลงในวัสดุทุกตัว
  zone(m, ground = true) {
    m.onBeforeCompile = s => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <project_vertex>', `#include <project_vertex>
        vec4 wq=vec4(transformed,1.);
        #ifdef USE_INSTANCING
        wq=instanceMatrix*wq;
        #endif
        vWP=(modelMatrix*wq).xyz;`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <tonemapping_fragment>', `
        float yz=smoothstep(${Y0.toFixed(1)}-.5,${Y0.toFixed(1)}+.3,vWP.x)*(1.-smoothstep(${Y1.toFixed(1)}-.3,${Y1.toFixed(1)}+.5,vWP.x))*(1.-smoothstep(${HALF_D.toFixed(1)},${HALF_D.toFixed(1)}+.3,abs(vWP.z)));
        gl_FragColor.rgb*=mix(vec3(1.),vec3(1.08,.84,.36),yz);
        ${ground ? 'gl_FragColor.rgb*=mix(.62,1.,smoothstep(0.,1.5,vWP.y));' : ''}
        #include <tonemapping_fragment>`);
    }; m.customProgramCacheKey = () => 'z' + ground; return m;
  }
  materials() {
    const S = o => new T.MeshStandardMaterial(o), z = (m, g) => this.zone(m, g);
    this.m = {
      paint: z(S({ vertexColors: true, roughness: .42, metalness: 0 })), metal: z(S({ vertexColors: true, roughness: .27, metalness: .92 })), mirror: z(S({ vertexColors: true, color: 0xc3b8ff, roughness: .06, metalness: 1, side: T.DoubleSide, emissive: 0x2a1c60, emissiveIntensity: .5 })),
      glass: z(S({ vertexColors: true, roughness: .04, metalness: 0, transparent: true, opacity: .17, depthWrite: false, envMapIntensity: 1.8 })), glow: new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
      floor: z(S({ map: TX.cleanFloor(), roughness: .3, metalness: 0 }), false), conc: S({ map: TX.concrete(), roughness: .75 }), wall: z(S({ vertexColors: true, roughness: .6 }), false),
    };
  }
  dynMats() {
    const S = o => this.zone(new T.MeshStandardMaterial(o), false), gl = TX.glow(), A = { transparent: true, depthWrite: false, fog: false, toneMapped: false };
    return {
      paint: S({ roughness: .42 }), metal: S({ roughness: .24, metalness: .92 }), mirror: S({ color: 0xc9c0ff, roughness: .06, metalness: 1 }), hot: new T.MeshBasicMaterial({ toneMapped: false }),
      wafer: S({ map: TX.wafer(), roughness: .16, metalness: .62, envMapIntensity: 1.25 }), copper: S({ map: TX.wafer(), color: 0xffa268, roughness: .2, metalness: .7 }),
      add: new T.MeshBasicMaterial({ ...A, blending: T.AdditiveBlending }), halo: new T.MeshBasicMaterial({ ...A, map: gl, blending: T.AdditiveBlending }), smoke: new T.MeshBasicMaterial({ ...A, map: gl, opacity: .3, fog: true }),
      pad: new T.MeshBasicMaterial({ ...A, map: this.padTex(), opacity: .5 }), blob: new T.MeshBasicMaterial({ ...A, map: TX.blob(), color: 0x10181c, opacity: .62 }), sel: new T.MeshBasicMaterial({ ...A, map: this.selTex() }), foup: S({ roughness: .18, metalness: .05, envMapIntensity: 1.4 }),
    };
  }
  padTex() { return TX.tex(TX.cv(256, 256, g => { g.strokeStyle = '#5b757d'; g.lineWidth = 5; g.setLineDash([22, 14]); g.strokeRect(8, 8, 240, 240); g.setLineDash([]); g.lineWidth = 9; g.beginPath(); g.moveTo(128, 100); g.lineTo(128, 156); g.moveTo(100, 128); g.lineTo(156, 128); g.stroke(); })); }
  selTex() { return TX.tex(TX.cv(256, 256, g => { g.strokeStyle = '#fff'; g.lineWidth = 7; const L = 46; for (const [x, y, a, b] of [[10, 10, 1, 1], [246, 10, -1, 1], [10, 246, 1, -1], [246, 246, -1, -1]]) { g.beginPath(); g.moveTo(x + a * L, y); g.lineTo(x, y); g.lineTo(x, y + b * L); g.stroke(); } })); }
  dynGeos() {
    const w = new T.CylinderGeometry(1, 1, .022, 40), u = w.attributes.uv, p = w.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getX(i) * .49 + .5, p.getZ(i) * .49 + .5);
    const ing = new T.LatheGeometry([[0, -.5], [.2, -.47], [.5, -.38], [.5, .36], [.34, .43], [.08, .48], [.06, .5], [0, .5]].map(a => new T.Vector2(...a)), 24), pad = new T.PlaneGeometry(1, 1); pad.rotateX(-PI / 2);
    return { box: chamfer(1, 1, 1, .06), cyl: new T.CylinderGeometry(.5, .5, 1, 24), sphere: new T.SphereGeometry(.5, 14, 10), wafer: w, ingot: ing, cone: new T.CylinderGeometry(.5, .28, 1, 18, 1, true), beam: new T.CylinderGeometry(.5, .5, 1, 8, 1, true), flare: new T.PlaneGeometry(1, 1), pad, foup: chamfer(1, 1, 1, .14) };
  }

  mesh(geo, mat, o = {}) { const m = new T.Mesh(geo, mat); m.castShadow = !!o.cast; m.receiveShadow = o.recv !== false; if (o.order) m.renderOrder = o.order; this.scene.add(m); return m; }
  addBuilt(b, cast = true) { const t = b.build(); for (const k in t) this.mesh(toGeometry(t[k]), this.m[k], { cast: cast && k !== 'glass' && k !== 'glow', order: k === 'glass' ? 3 : 0 }); }
  plane(x0, x1, z0, z1, y, mat, rep) { const g = new T.PlaneGeometry(x1 - x0, z1 - z0); g.rotateX(-PI / 2); const u = g.attributes.uv; if (rep) for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * (x1 - x0) / rep, u.getY(i) * (z1 - z0) / rep); const m = this.mesh(g, mat); m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); return m; }

  building() {
    let b = new Builder(); const rails = [], H = 6.4, WC = 0xf3f5f3, D = HALF_D; const X0 = MAT_X0, X1 = FAB_X1;
    this.plane(X0, MAT_X1, -D, D, .012, this.m.conc, 8); this.plane(FAB_X0 - 1, X1, -D, D, .012, this.m.floor, 2.4);
    b.box(X1 - X0 + 2, .5, 2 * D + 2, (X0 + X1) / 2, -.26, 0, 0xc9cdca, 'paint', .06);
    // ผนังหลัง + หน้าต่าง
    const wall = (x0, x1, c, band) => { const w = x1 - x0, m = (x0 + x1) / 2; b.box(w, 2.2, .4, m, 1.1, -D - .2, c, 'wall', .02); b.box(w, 1.2, .4, m, H - .6, -D - .2, c, 'wall', .02); b.box(w, H - 3.4, .06, m, 2.2 + (H - 3.4) / 2, -D - .2, 0xa9d2e2, 'glass', .005); for (let x = x0; x <= x1 + .1; x += (x1 - x0) / Math.round((x1 - x0) / 5)) b.box(.24, H, .5, x, H / 2, -D - .2, 0xd8dedd, 'wall', .02); b.box(w, .16, .06, m, 2, -D + .02, band, 'wall', .01); b.box(w, .3, .7, m, H + .1, -D - .2, 0x39474c, 'paint', .04); };
    wall(X0, MAT_X1, 0xc3c7c2, 0xd9a21c); wall(FAB_X0 - 1, X1, WC, 0x3aa6a0);
    for (const [x, c] of [[X0 - .2, 0xc3c7c2], [X1 + .2, WC]]) { b.box(.4, 1.2, 2 * D + .8, x, .6, 0, c, 'wall', .03); b.box(.08, 2.6, 2 * D, x, 2.5, 0, 0xa9d2e2, 'glass', .005); b.box(.3, .2, 2 * D + .8, x, 3.9, 0, 0x39474c, 'paint', .03); for (let z = -D; z <= D; z += 5) b.box(.22, 3.9, .22, x, 1.95, z, 0xd8dedd, 'wall', .02); }
    b.box(X1 - X0, .5, .3, (X0 + X1) / 2, .25, D + .15, 0xd8dedd, 'wall', .03); b.box(X1 - X0, .9, .05, (X0 + X1) / 2, .95, D + .15, 0xa9d2e2, 'glass', .005); b.box(X1 - X0, .07, .12, (X0 + X1) / 2, 1.42, D + .15, 0x39474c, 'metal', .02);
    // ผนังกั้นกระจก: โรงวัตถุดิบ | ห้องสะอาด , โซนไฟเหลือง
    const part = (x, c, solid) => { for (const [z0, z1] of [[-D, -1.7], [1.7, D]]) { const L = z1 - z0, m = (z0 + z1) / 2; b.box(solid ? .5 : .14, solid ? 1 : .4, L, x, solid ? .5 : .2, m, solid ? WC : 0xd8dedd, 'wall', .03); b.box(.06, 2.7, L, x, 2, m, c, 'glass', .005); b.box(.2, .14, L, x, 3.4, m, 0xd8dedd, 'wall', .02); for (let z = z0; z <= z1 + .1; z += L / 4) b.box(.14, 3.4, .14, x, 1.7, z, 0xd8dedd, 'wall', .02); } };
    part((MAT_X1 + FAB_X0 - 1) / 2, 0xb5dbe8, 1); part(Y0 - .05, 0xf2b530, 0); part(Y1 + .05, 0xf2b530, 0);
    // ทางเดินคาดเส้นในโรงวัตถุดิบ
    for (const z of [-.95, 1.05]) b.box(MAT_X1 - X0 - 1, .012, .1, (X0 + MAT_X1) / 2, .02, z * 1.0, 0xe0aa1c, 'wall', .002);
    // รางขนส่งเหนือหัว
    const rail = (x0, z0, x1, z1) => { const L = Math.abs(x1 - x0) + Math.abs(z1 - z0), hz = x0 !== x1; for (const o of [-.17, .17]) b.box(hz ? L : .07, .1, hz ? .07 : L, (x0 + x1) / 2 + (hz ? 0 : o), RAIL + .35, (z0 + z1) / 2 + (hz ? o : 0), 0xb9c3c7, 'paint', .015); };
    rails.push([X0 + 1, 0, X1 - 1, 0]); this.lane = {}; for (const k of ORDER) { this.lane[k] = BAY[k].x0 + .02; rails.push([this.lane[k], ROWS[0] + 1, this.lane[k], ROWS[MACH[k].slots === 3 ? 2 : 3] + 3.2]); }
    for (const k of ORDER) b.box(.13, RAIL + .3, .13, this.lane[k], (RAIL + .3) / 2, -.5, 0xc7cfd2, 'paint', .02);
    this.addBuilt(b); const rb = new Builder(); b = rb; for (const [a, c, d, e] of rails) rail(a, c, d, e); this.rails = this.mesh(toGeometry(rb.build().paint), this.m.paint, { cast: true });
    // เพดานและผนังหน้า มองเห็นเฉพาะจากด้านใน (โหมดเดินชม)
    const ct = TX.tex(TX.cv(128, 128, g => { g.fillStyle = '#d5dbdb'; g.fillRect(0, 0, 128, 128); g.fillStyle = '#fff'; g.fillRect(10, 26, 108, 76); g.strokeStyle = '#a5b0b2'; g.lineWidth = 3; g.strokeRect(0, 0, 128, 128); }), { rep: 1 });
    const cm = this.zone(new T.MeshBasicMaterial({ map: ct }), false), c = new T.PlaneGeometry(X1 - X0, 2 * D); c.rotateX(PI / 2); const u = c.attributes.uv; for (let i = 0; i < 4; i++) u.setXY(i, u.getX(i) * (X1 - X0) / 2.4, u.getY(i) * 2 * D / 2.4); this.mesh(c, cm, { recv: false }).position.set((X0 + X1) / 2, H, 0);
    const f = new T.PlaneGeometry(X1 - X0, H - 1.4); f.rotateY(PI); this.mesh(f, this.zone(new T.MeshStandardMaterial({ color: WC, roughness: .7 }), false)).position.set((X0 + X1) / 2, 1.4 + (H - 1.4) / 2, D + .16);
    // ป้าย
    const L = ORDER.map(k => ({ key: k, text: MACH[k].short, color: MACH[k].zone === 'mat' ? '#3c4244' : '#40585f' })); L.push({ key: 'mat', text: 'โรงวัตถุดิบ', color: '#8a6410', fs: 96 }, { key: 'fab', text: 'ห้องสะอาด', color: '#1f7f7a', fs: 96 }); CUST.forEach((c, i) => L.push({ key: 'c' + i, text: c.name, color: '#fff', fs: 88 })); L.push({ key: 'sup', text: 'วัตถุดิบ', color: '#fff', fs: 88 });
    this.lab = TX.labels(L); this.labMat = this.zone(new T.MeshBasicMaterial({ map: this.lab.tex, transparent: true, depthWrite: false }), false);
    const G = { p: [], n: [], c: [], u: [], i: [] }, q = (k, x, y, z, h, flat, cx = 1) => { const l = this.lab.uv[k], w = h * l.asp, b = G.p.length / 3, x0 = cx ? x - w / 2 : x; for (const [a, c] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { G.p.push(x0 + a * w, flat ? y : y + c * h, flat ? z - c * h : z); G.n.push(0, flat ? 1 : 0, flat ? 0 : 1); G.c.push(1, 1, 1); G.u.push(lerp(l.u0, l.u1, a), lerp(l.v0, l.v1, c)); } G.i.push(b, b + 1, b + 2, b, b + 2, b + 3); };
    for (const k of ORDER) { const w = Math.min(1.15, (MACH[k].w - .8) / this.lab.uv[k].asp); q(k, BAY[k].x, .03, HALF_D - .15, w, true); }
    q('mat', (MAT_X0 + MAT_X1) / 2, 5.24, -D + .06, 1.1, false); q('fab', BAY.dep.x + 1.5, 5.24, -D + .06, 1.1, false); this.mesh(toGeometry(G), this.labMat, { recv: false, order: 1 });
  }
  outside() {
    const gm = new T.MeshStandardMaterial({ map: TX.grass(), roughness: 1 }); this.plane(-300, 300, -240, 200, -.42, gm, 9);
    const b = new Builder(), X0 = MAT_X0, X1 = FAB_X1; b.box(600, .1, 7, 0, -.38, 26.5, 0x565b5e, 'wall', .01); b.box(X1 - X0 + 14, .1, 6.6, (X0 + X1) / 2, -.37, 19.7, 0x9a9e9d, 'wall', .01); for (let x = -120; x < 120; x += 6) b.box(2.6, .02, .16, x, -.31, 26.5, 0xf0f0ea, 'wall', .005); for (const z of [23.15, 29.85]) b.box(600, .16, .3, 0, -.35, z, 0xc9cdca, 'wall', .02);
    for (const x of [BAY.arc.x, BAY.pack.x]) { b.box(8, .02, .18, x, -.3, 17.2, 0xf0b01c, 'wall', .005); for (const s of [-4, 4]) b.box(.18, .02, 5, x + s, -.3, 19.7, 0xf0b01c, 'wall', .005); }
    // กองทราย ถังแก๊ส หอหล่อเย็น สถานีไฟฟ้า
    b.add(new T.ConeGeometry(3.4, 2.6, 22), 'wall', 0xe6d3a6, X0 - 6.5, .85, 6); b.add(new T.ConeGeometry(2.5, 1.9, 20), 'wall', 0xdcc797, X0 - 5.4, .5, 10); b.add(new T.ConeGeometry(2.3, 1.7, 18), 'wall', 0x35373a, X0 - 6.4, .4, -1);
    for (let i = 0; i < 6; i++) { const x = FAB_X0 + 5 + i * 3.6; b.cyl(1.2, 1.2, 5.6, x, 2.6, -21, 0xf2f4f3, 'paint', 22); b.dome(1.2, x, 5.4, -21, 0xf2f4f3, 'paint'); b.ring(1.22, .06, x, 3.8, -21, [0x3aa6a0, 0xd9a21c, 0x5a7bff][i % 3], 'paint'); } b.pipe([[FAB_X0 + 4, 1, -19], [FAB_X0 + 24, 1, -19], [FAB_X0 + 24, 1, -15.6]], .16, 0xc4ccd0);
    this.tower = []; for (let i = 0; i < 2; i++) { const x = MAT_X0 + 10 + i * 11; b.cyl(2.5, 3.6, 7.5, x, 3.4, -25, 0xdadedb, 'paint', 30); b.cyl(2.3, 2.3, .05, x, 7.16, -25, 0x5b6468, 'paint', 26); this.tower.push([x, 7.6, -25]); }
    for (let i = 0; i < 4; i++) { b.box(2.2, 2.4, 1.8, X1 - 16 + i * 4, .8, -21, 0x8fa39a, 'paint', .08); for (let j = 0; j < 3; j++) b.cyl(.09, .15, .8, X1 - 16.6 + i * 4 + j * .6, 2.4, -21, 0x8a4a32, 'paint', 8); }
    b.box(16, 9, 9, X1 + 14, 4.1, -8, 0xe9edeb, 'wall', .1); for (let f = 0; f < 3; f++) b.box(16.1, 1.5, 9.1, X1 + 14, 1.9 + f * 2.8, -8, 0x5f8fa3, 'metal', .05); b.box(16.6, .4, 9.6, X1 + 14, 8.8, -8, 0x39474c, 'paint', .06);     // สำนักงาน
    this.addBuilt(b);
    let s = 99; const R = () => (s = s * 16807 % 2147483647) / 2147483647, tr = [], far = [];
    while (tr.length < 150) { const x = -130 + R() * 260, z = R() < .72 ? -31 - R() * 60 : 34 + R() * 26; tr.push([x, z, .8 + R() * .8]); } for (let i = 0; i < 9; i++) tr.push([X1 + 6 + i * 3, 13, .8]);
    const tg = new T.IcosahedronGeometry(1, 1), tm = new T.MeshStandardMaterial({ roughness: .95, flatShading: true }), I = new T.InstancedMesh(tg, tm, tr.length * 2), J = new T.InstancedMesh(new T.CylinderGeometry(.14, .2, 1.6, 6), new T.MeshStandardMaterial({ color: 0x6d5540, roughness: 1 }), tr.length), d = new T.Object3D(), c = new T.Color();
    tr.forEach(([x, z, k], i) => { d.rotation.set(0, R() * 6, 0); d.position.set(x, .3, z); d.scale.setScalar(k); d.updateMatrix(); J.setMatrixAt(i, d.matrix); for (let j = 0; j < 2; j++) { d.position.set(x + (R() - .5) * .5, 1.9 * k + j * 1.15 * k, z); d.scale.set((1.7 - j * .45) * k, (1.5 - j * .3) * k, (1.7 - j * .45) * k); d.updateMatrix(); I.setMatrixAt(i * 2 + j, d.matrix); I.setColorAt(i * 2 + j, c.setHSL(.25 + R() * .06, .3 + R() * .12, .3 + R() * .09)); } }); I.castShadow = false; this.scene.add(I, J);
    const C = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), new T.MeshStandardMaterial({ color: 0xd3dde2, roughness: .8 }), 60); for (let i = 0; i < 60; i++) { const h = 8 + R() * R() * 48; d.rotation.set(0, 0, 0); d.position.set(-190 + R() * 380, h / 2, -130 - R() * 60); d.scale.set(7 + R() * 9, h, 7 + R() * 9); d.updateMatrix(); C.setMatrixAt(i, d.matrix); } this.scene.add(C);
  }
  makeWorkers() {
    const fab = [[FAB_X0 + 2, FAB_X1 - 2]], out = []; for (let i = 0; i < 13; i++) {
      const mat = i < 4, z = mat ? [0, 7.5, -7.6, .5][i] : [.45, -.45, 7.6, -7.6, 7.4, .2, -7.4, 13.9, 7.7][i - 4], [a, b] = mat ? [MAT_X0 + 2, MAT_X1 - 2] : fab[0], suit = mat ? 0x2f5f86 : 0xf7f9fa, D = (g, c, o) => this.dyn.make(g, 'paint', c, o);
      out.push({ z, a, b, x: a + (b - a) * ((i * .37) % 1), dir: i % 2 ? 1 : -1, sp: .9 + (i % 3) * .25, wait: 0, body: D('cyl', suit, { sx: .46, sy: .72, sz: .32 }), head: D('sphere', mat ? 0xe8b01c : suit, { sx: .32, sy: .34, sz: .32 }), vis: D('box', mat ? 0xd9a983 : 0x37505a, { sx: .1, sy: .12, sz: .22 }), l1: D('cyl', suit, { sx: .17, sy: .78, sz: .17 }), l2: D('cyl', suit, { sx: .17, sy: .78, sz: .17 }), ph: i });
    } return out;
  }

  // ---------- ซิงก์กับสถานะเกม ----------
  syncMachines(ms) {
    if (this.stat) for (const m of this.stat) { this.scene.remove(m); m.geometry.dispose(); }
    const acc = {}, used = new Set(); this.boxes = [];
    for (const m of ms) { const p = slotPos(m.type, m.slot); appendAt(acc, template(m.type), p.x, 0, p.z); used.add(m.type + m.slot); if (!this.lives.has(m.id)) { const l = live(m.type, this.dyn, p.x, p.z); const s = MACH[m.type].size; l.lamp = [0xff3b30, 0xffb400, 0x2fd35f].map((c, i) => this.dyn.make('cyl', 'hot', c, { x: p.x + s[0] / 2 - .22, z: p.z - s[2] / 2 + .3, y: s[1] + .25 + (2 - i) * .2, sx: .17, sy: .18, sz: .17 })); this.lives.set(m.id, l); } }
    const ids = new Set(ms.map(m => m.id)); for (const [id, l] of this.lives) if (!ids.has(id)) { l.free(); l.lamp.forEach(h => this.dyn.free(h)); this.lives.delete(id); }
    this.stat = []; for (const k in acc) this.stat.push(this.mesh(toGeometry(acc[k]), this.m[k], { cast: k !== 'glass' && k !== 'glow', order: k === 'glass' ? 3 : 0 }));
    this.pads.forEach(h => this.dyn.free(h)); this.pads = [];
    for (const k of ORDER) for (let i = 0; i < MACH[k].slots; i++) { const p = slotPos(k, i), s = MACH[k].size, u = used.has(k + i); this.boxes.push({ type: k, slot: i, id: u ? ms.find(m => m.type === k && m.slot === i).id : 0, b: new T.Box3(new T.Vector3(p.x - s[0] / 2, 0, p.z - s[2] / 2), new T.Vector3(p.x + s[0] / 2, u ? s[1] : .1, p.z + s[2] / 2 + (u ? .6 : 0))) }); if (!u) this.pads.push(this.dyn.make('pad', 'pad', 0xffffff, { x: p.x, z: p.z, y: .035, sx: s[0], sz: s[2] })); }
    for (const m of ms) { const p = slotPos(m.type, m.slot), s = MACH[m.type].size; this.pads.push(this.dyn.make('pad', 'blob', 0xffffff, { x: p.x, z: p.z + .15, y: .03, sx: s[0] * 1.42 + .6, sz: s[2] * 1.45 + .8 })); }
    this.r.shadowMap.needsUpdate = true;
  }
  select(type, slot) { const h = this.sel; if (type === undefined) { h.on = false; return; } const p = slotPos(type, slot), s = MACH[type].size; Object.assign(h, { on: true, x: p.x, z: p.z + .2, sx: s[0] + 1, sz: s[2] + 1.6 }); }
  path(it, to) {
    const a = [it.fx, it.fz], p = portPos(to.type, to.slot), la = this.lane[it.ft] ?? a[0], lb = this.lane[to.type];
    const P = [[a[0], 1.15, a[1]], [a[0], RAIL - .5, a[1]], [la, RAIL - .5, a[1]]]; if (la !== lb) P.push([la, RAIL - .5, 0], [lb, RAIL - .5, 0]); P.push([lb, RAIL - .5, p.z], [p.x, RAIL - .5, p.z], [p.x, 1.15, p.z]); return P;
  }
  carriers(sim, dt) {
    const seen = new Set(), wait = {};
    for (const it of sim.s.items) {
      seen.add(it.id); let c = this.carr.get(it.id);
      if (!c) { const lot = it.kind === 'lot', col = lot ? NODES[it.node].color : { mg: 0x6b625a, poly: 0x8d9db0, ingot: 0xaab6c0 }[it.kind]; c = { b: it.kind === 'ingot' ? this.dyn.make('ingot', 'metal', col, { rz: PI / 2, sx: .58, sz: .58, sy: .88 }) : this.dyn.make('foup', 'foup', col, { sx: .66, sy: .6, sz: .62 }), t: this.dyn.make('box', 'paint', lot ? 0xf4f6f6 : 0x3b4245, { sx: .5, sy: .08, sz: .5 }), v: this.dyn.make('box', 'paint', 0xf4f6f6, { sx: .95, sy: .34, sz: .52 }), w: this.dyn.make('box', 'metal', 0x8c979c, { sx: .03, sz: .3 }), to: 0 }; this.carr.set(it.id, c); }
      const m = it.to && sim.mach(it.to), mv = m && it.tt < it.td;
      if (mv) {
        if (c.to !== it.to || !c.P) { c.to = it.to; c.P = this.path(it, m); c.L = [0]; for (let i = 1; i < c.P.length; i++) c.L.push(c.L[i - 1] + Math.hypot(c.P[i][0] - c.P[i - 1][0], (c.P[i][1] - c.P[i - 1][1]) * 1.6, c.P[i][2] - c.P[i - 1][2])); }
        const d = ease(it.tt / it.td) * .35 * c.L.at(-1) + it.tt / it.td * .65 * c.L.at(-1); let i = 1; while (i < c.L.length - 1 && c.L[i] < d) i++; const u = clamp((d - c.L[i - 1]) / (c.L[i] - c.L[i - 1] || 1), 0, 1), A = c.P[i - 1], B = c.P[i]; c.x = lerp(A[0], B[0], u); c.y = lerp(A[1], B[1], u); c.z = lerp(A[2], B[2], u);
        c.v.on = c.w.on = true; c.b.on = true; c.t.on = it.kind !== 'ingot';
      } else {
        c.v.on = c.w.on = false; if (m) { const n = it.busy ? 0 : (wait[m.id] = (wait[m.id] || 0) + 1), p = portPos(m.type, m.slot); c.x = p.x + (n ? (n % 2 ? 1 : -1) * Math.ceil(n / 2) * .95 : 0); c.y = 1.12; c.z = p.z - .02; c.b.on = n < 4 && !(it.busy && it.kind !== 'lot'); c.t.on = c.b.on && it.kind !== 'ingot'; } else { c.x = it.x; c.y = 1.12; c.z = it.z; }
      }
      c.b.x = c.t.x = c.v.x = c.w.x = c.x; c.b.z = c.t.z = c.v.z = c.w.z = c.z; c.b.y = c.y; c.t.y = c.y + .33; c.v.y = RAIL + .2; c.w.y = (c.y + .35 + RAIL) / 2; c.w.sy = Math.max(.05, RAIL - c.y - .35);
    }
    for (const [id, c] of this.carr) if (!seen.has(id)) { for (const k of 'btvw') this.dyn.free(c[k]); this.carr.delete(id); }
  }
  truck(kind, ci) {
    if (this.trucks.length > 3) return; const col = kind === 'in' ? 0xd9861c : CUST[ci].color, D = this.dyn, P = 'paint', q = [], a = (g, m, c, x, y, z, sx, sy, sz, rx = 0) => q.push([D.make(g, m, c, { sx, sy, sz, rx }), x, y, z]);
    a('box', P, col, .9, 1.75, 0, 5.4, 2.5, 2.3); a('box', P, 0xf4f5f3, -2.95, 1.35, 0, 1.7, 1.9, 2.1); a('box', 'metal', 0x2b3c44, -3.35, 1.75, 0, 1, .8, 2.13); a('box', P, 0x2a2f32, 0, .45, 0, 7.4, .22, 1.8); for (const x of [-2.9, 1.6, 2.7]) for (const s of [-1, 1]) a('cyl', P, 0x1d2022, x, .42, s * .95, .86, .3, .86, PI / 2);
    const l = this.lab.uv[kind === 'in' ? 'sup' : 'c' + ci], h = Math.min(1.25, 4.8 / l.asp), g = new T.PlaneGeometry(h * l.asp, h), u = g.attributes.uv; [[0, 1], [1, 1], [0, 0], [1, 0]].forEach(([x, y], i) => u.setXY(i, lerp(l.u0, l.u1, x), lerp(l.v0, l.v1, y))); const lab = this.mesh(g, this.labMat, { recv: false, order: 1 });
    this.trucks.push({ q, lab, t: -this.trucks.length * 1.8, sx: kind === 'in' ? BAY.arc.x : BAY.pack.x });
  }
  moveTrucks(dt) {
    for (const k of [...this.trucks]) { k.t += dt; const t = k.t, IN = 4.2, ST = 3, OUT = 4.2; let x, z; if (t < IN) { const u = 1 - (1 - clamp(t / IN, 0, 1)) ** 2; x = k.sx + (1 - u) * 85; z = lerp(27.8, 19.6, ease(clamp((u - .72) / .28, 0, 1))); } else if (t < IN + ST) { x = k.sx; z = 19.6; } else { const u = clamp((t - IN - ST) / OUT, 0, 1) ** 2; x = k.sx - u * 95; z = lerp(19.6, 27.8, ease(clamp(u / .28, 0, 1))); }
      for (const [h, a, b, c] of k.q) { h.x = x + a; h.y = b - .3; h.z = z + c; } k.lab.position.set(x + .9, 1.5, z + 1.17); if (t > IN + ST + OUT) { k.q.forEach(o => this.dyn.free(o[0])); this.scene.remove(k.lab); k.lab.geometry.dispose(); this.trucks.splice(this.trucks.indexOf(k), 1); } }
  }

  // ---------- กล้อง ----------
  focus(type, slot, close) { const s = MACH[type].size, p = slot === undefined ? { x: BAY[type].x, z: 0 } : slotPos(type, slot), wide = innerWidth > innerHeight; this.g.az = close ? -.18 : 0; this.g.el = close ? .5 : .78; this.g.d = close ? Math.max(s[0] * (wide ? 1.55 : 2.5), s[1] * 2.3, 9) : wide ? 34 : 46; this.g.y = close ? s[1] * .42 : 1; this.g.x = p.x; this.g.z = p.z; this.shift = close ? 1 : 0; }
  pan(dx, dy) { const k = this.g.d * (innerWidth < innerHeight ? 1.02 : .73) / innerHeight, c = Math.cos(this.g.az), s = Math.sin(this.g.az), v = dy / Math.max(.45, Math.sin(this.g.el)); this.g.x -= (dx * c + v * s) * k; this.g.z -= (-dx * s + v * c) * k; this.bound(); }
  bound() { const g = this.g; g.x = clamp(g.x, MAT_X0 - 6, FAB_X1 + 8); g.z = clamp(g.z, -HALF_D - 4, HALF_D + 7); g.d = clamp(g.d, 7, 95); g.el = clamp(g.el, .16, 1.45); if (g.d > 24) { g.y = lerp(g.y, 1, .1); this.shift = 0; } }
  zoom(f) { this.g.d *= f; this.bound(); } turn(a, e) { this.g.az += a; this.g.el += e; this.bound(); }
  setWalk(on) { this.walk = on ? { x: clamp(this.c.x, MAT_X0 + 2, FAB_X1 - 2), z: 7.5, yaw: 0, pitch: -.04, mx: 0, mz: 0, bob: 0 } : null; this.cam.near = on ? .12 : .3; this.cam.fov = on ? (innerWidth < innerHeight ? 74 : 60) : innerWidth < innerHeight ? 54 : 40; this.cam.updateProjectionMatrix(); }
  moveWalk(dt) {
    const w = this.walk, s = Math.sin(w.yaw), c = Math.cos(w.yaw), v = 3.6 * dt, dx = (w.mx * c + w.mz * s) * v, dz = (-w.mx * s + w.mz * c) * v, hit = (x, z) => { if (x < MAT_X0 + .5 || x > FAB_X1 - .5 || Math.abs(z) > HALF_D - .5) return true; for (const b of this.boxes) if (b.id && x > b.b.min.x - .35 && x < b.b.max.x + .35 && z > b.b.min.z - .35 && z < b.b.max.z + .35) return true; for (const wx of [(MAT_X1 + FAB_X0 - 1) / 2, Y0, Y1]) if (Math.abs(x - wx) < .45 && Math.abs(z) > 1.5) return true; return false; };
    if (!hit(w.x + dx, w.z) || hit(w.x, w.z)) w.x = clamp(w.x + dx, MAT_X0 + .6, FAB_X1 - .6); if (!hit(w.x, w.z + dz) || hit(w.x, w.z)) w.z = clamp(w.z + dz, -HALF_D + .6, HALF_D - .6);
    w.bob += Math.hypot(dx, dz) * 2.1; this.cam.position.set(w.x, 1.66 + Math.sin(w.bob * 2) * .025, w.z); this.cam.rotation.set(w.pitch, w.yaw, 0, 'YXZ');
  }
  pick(px, py) {
    this.ray.setFromCamera(new T.Vector2(px / innerWidth * 2 - 1, 1 - py / innerHeight * 2), this.cam); let best = null, bd = 1e9; const v = new T.Vector3(); for (const b of this.boxes) if (this.ray.ray.intersectBox(b.b, v)) { const d = v.distanceTo(this.ray.ray.origin); if (d < bd) { bd = d; best = b; } } return best;
  }
  project(x, y, z) { const v = new T.Vector3(x, y, z).project(this.cam); return v.z > 1 ? null : [(v.x + 1) / 2 * innerWidth, (1 - v.y) / 2 * innerHeight]; }

  frame(sim, dt) {
    this.time += dt; const c = this.c, g = this.g, k = 1 - Math.exp(-dt * 7);
    if (this.walk) this.moveWalk(dt); else { for (const n of ['x', 'z', 'y', 'd', 'az', 'el']) c[n] += (g[n] - c[n]) * k; const r = c.d * Math.cos(c.el); this.cam.position.set(c.x + Math.sin(c.az) * r, c.y + c.d * Math.sin(c.el), c.z + Math.cos(c.az) * r); this.cam.lookAt(c.x, c.y, c.z); }
    this.rails.visible = !!this.walk || c.d > 19;
    if (this.offset) { const [ox, oy] = this.offset; this.cam.setViewOffset(innerWidth, innerHeight, this.walk ? 0 : ox, this.walk ? 0 : oy, innerWidth, innerHeight); }
    const now = sim ? sim.s.machines : [], far = 75 ** 2, P = this.cam.position;
    for (const m of now) {
      const l = this.lives.get(m.id); if (!l) continue; const p = slotPos(m.type, m.slot), run = m.st === 'run' ? 1 : 0; l.run += (run - l.run) * Math.min(1, dt * (run ? 4 : MACH[m.type].litho ? .3 : 2)); const blink = m.st === 'block' && this.time % 1 < .5, lit = m.st === 'run' ? 2 : m.st === 'block' ? (blink ? 0 : -1) : m.st === 'pm' ? (this.time % .6 < .3 ? 1 : -1) : 1; l.lamp.forEach((h, i) => h.i = i === lit ? 1.6 : .16);
      if ((p.x - P.x) ** 2 + (p.z - P.z) ** 2 < far) { l.t += dt * (.25 + .75 * l.run); l.f(l.t, dt, l.run, run ? m.prog / m.dur : 0); }
    }
    if (sim) this.carriers(sim, dt); this.moveTrucks(dt);
    for (const w of this.workers) { if (w.wait > 0) w.wait -= dt; else { w.x += w.dir * w.sp * dt; w.ph += dt * w.sp * 6; if (w.x > w.b || w.x < w.a) { w.dir *= -1; w.x = clamp(w.x, w.a, w.b); } if (Math.random() < dt * .06) w.wait = 1 + Math.random() * 4; } const s = w.wait > 0 ? 0 : Math.sin(w.ph) * .32; for (const h of [w.body, w.head, w.vis, w.l1, w.l2]) { h.x = w.x; h.z = w.z; } w.body.y = 1.08; w.head.y = 1.58; w.vis.y = 1.58; w.vis.x += w.dir * .13; w.l1.y = w.l2.y = .4; w.l1.rz = s; w.l2.rz = -s; w.l1.z -= .1; w.l2.z += .1; w.l1.x += s * .3; w.l2.x -= s * .3; }
    for (const s of this.steam) { s.p = (s.p + dt * .09) % 1; const t = this.tower[s.n]; Object.assign(s.h, { x: t[0] + s.p * 5 + Math.sin(s.p * 9 + s.n) * .5, y: t[1] + s.p * 11, z: t[2], sx: 3 + s.p * 8, sy: 3 + s.p * 8, i: 1.1, on: true }); }
    if (this.sel.on) this.sel.i = .8 + Math.sin(this.time * 4) * .25;
    this.dyn.flush(this.cam); this.r.render(this.scene, this.cam);
    // ลดความละเอียดเองเมื่อเครื่องช้า
    if (this.auto && dt < .3) { this.avg = this.avg ? lerp(this.avg, dt, .04) : dt; if (this.avg > 1 / 38) this.slow += dt; else this.slow = Math.max(0, this.slow - dt); if (this.slow > 2.5 && this.ratio > .85) { this.ratio = Math.max(.85, this.ratio * .82); this.slow = 0; this.avg = 1 / 50; this.resize(); } }
  }
}
