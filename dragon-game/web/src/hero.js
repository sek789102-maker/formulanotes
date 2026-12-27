import * as THREE from 'three';
import { damp, clamp, lerp, ss, loadBin, TAU } from './util.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion();
const a = V(), b = V(), c = V(), q = Q(), q2 = Q(), e = new THREE.Euler();
export const NOISE = `float dh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float dn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(dh(i), dh(i + vec3(1, 0, 0)), f.x), mix(dh(i + vec3(0, 1, 0)), dh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(dh(i + vec3(0, 0, 1)), dh(i + vec3(1, 0, 1)), f.x), mix(dh(i + vec3(0, 1, 1)), dh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`;

// ลวดลายเสื้อผ้าวาดจากตำแหน่งในท่าผูก จึงคมทุกระยะ (ระยะต่าง ๆ ตรงกับ tools/characters.py)
const CLOTH = `
  const vec3 AZ = vec3(.014, .156, .30), NV = vec3(.008, .035, .085), WH = vec3(.80, .77, .71), GD = vec3(.72, .37, .055), SK = vec3(.80, .49, .33);
  float ln_(float d, float w) { float a = fwidth(d) * .8 + 1e-5; return 1. - smoothstep(w - a, w + a, abs(d)); }
  float st_(float d) { float a = fwidth(d) * .8 + 1e-5; return smoothstep(a, -a, d); }
  vec3 cloth(vec3 p, float id, vec3 c, float ao, inout float kind) {
    float g = 0.; vec3 q = vec3(abs(p.x), p.yz);
    if (id < 1.5) { c = SK * ao; vec2 e = q.xy - vec2(.030, 1.676); if (p.z > .06) { float lid = length(e / vec2(.0165, .0082)); c = mix(c, vec3(.75), st_(lid - 1.) * ao); c = mix(c, vec3(.03, .10, .16), st_(length(e - vec2(-.001, .0005)) - .0072) * st_(lid - 1.)); c = mix(c, vec3(.004), st_(length(e) - .0034)); c = mix(c, vec3(.01), st_(abs(lid - 1.02) - .10) * step(-.001, e.y));
        float bx = q.x - .031; c = mix(c, vec3(.012), st_(abs(p.y - 1.6985 - .16 * bx + 7. * bx * bx) - .0030 * smoothstep(.026, .012, abs(bx)))); c = mix(c, vec3(.48, .13, .11) * ao, st_(length((p.xy - vec2(0., 1.6105)) / vec2(.0200, .0062)) - 1.) * .75); c = mix(c, c * vec3(1.05, .78, .74), smoothstep(.03, .0, length(q.xy - vec2(.046, 1.640))) * .5); } kind = .25; }
    else if (id < 2.5) { c = vec3(.012, .010, .014) * (.7 + .6 * sin(p.x * 900. + p.y * 40.) * .3 + .3); kind = .5; }
    else if (id < 3.5) g = 1.;
    else if (id < 4.5) { c = AZ; float v = abs(p.x + .012) - (p.y - 1.235) * .34; if (p.z > 0. && p.y > 1.2) { c = mix(c, WH, st_(v)); g = max(ln_(v - .002, .0085), ln_(v - .019, .0014)); c = mix(c, NV, ln_(v - .013, .0045)); }
      if (p.z < -.03) { vec2 b = p.xy - vec2(0., 1.315); float r = length(b), a = atan(b.x, b.y); g = max(g, max(ln_(r - .082, .0022), ln_(r - .074, .0012))); g = max(g, ln_(r - .040 - .020 * sin(a * 2.5 + r * 55.), .0036) * st_(r - .070)); c = mix(c, NV, st_(r - .078)); }
      float cl = p.y - 1.525 - .3 * max(-p.z, 0.); if (length(p.xz) < .1) g = max(g, ln_(cl, .0055)); c *= .85 + .15 * dn(p * vec3(60., 9., 60.)); }
    else if (id < 5.5) { c = NV; g = max(ln_(abs(p.y - 1.035) - .037, .0032), ln_(sin(atan(p.x, p.z) * 22.) * .008 + p.y - 1.035, .0022)); float b = length(p.xy - vec2(0., 1.035)); if (p.z > .1 && b < .034) { g = 1.; if (b < .018) { g = 0.; c = vec3(.10, .55, .34); kind = .5; } } if (p.y < .965) { c = vec3(.10, .55, .34); g = 0.; kind = .5; } }
    else if (id < 6.5) { float a = atan(p.x, p.z), bot = .34 - .10 * smoothstep(.4, -1., cos(a)), y = p.y - bot, fo = sin(a * 11. + sin(a * 3.) * 1.5); c = mix(AZ, NV, smoothstep(.34, .0, y) * .85); c = mix(c, WH * .8, st_(fo + .62) * .55 * smoothstep(.02, .12, y));
      g = max(st_(y - .013), ln_(y - .024, .0015)); float w = y - .062 - .016 * sin(a * 26.); g = max(g, ln_(w, .0020)); g = max(g, ln_(y - .062 + .016 * sin(a * 26.), .0020)); c *= .8 + .2 * fo; }
    else if (id < 7.5) { vec3 d = vec3(.62, -.785, 0.); float h = dot(q - vec3(.185, 1.425, -.01), d); c = mix(AZ, WH, st_(.195 - h)); g = max(ln_(h - .195, .0055), st_(.487 - h)); c = mix(c, AZ, ln_(h - .462, .012)); g = max(g, ln_(h - .445, .0018)); }
    else if (id < 8.5) { vec3 d = vec3(.62, -.785, 0.); float h = dot(q - vec3(.5105, 1.0129, -.01), d); c = mix(SK, NV, st_(h + .008)); g = max(ln_(h + .012, .0035), ln_(h + .09, .003)); kind = .25; }
    else if (id < 9.5) { c = p.y > .339 ? WH * .75 : vec3(.016, .019, .028); g = max(ln_(p.y - .355, .012), ln_(p.y - .018, .0025)); if (p.y < .339) kind = .5; }
    else { c = mix(WH, vec3(.45, .012, .02), st_(p.y - .42)); g = ln_(p.y - .435, .005); }
    c = mix(c, GD, g); if (g > .5) kind = 1.; return c * ao; }`;

// ท่าทาง: ทิศของแขนท่อนบน/ล่าง (ในกรอบลำตัว) + มุมขา/ลำตัว
const P = (o) => Object.assign({ y: 0, lean: 0, yaw: 0, roll: 0, sp: 0, sy: 0, hp: 0, hy: 0, aL: [.35, -.93, .0], fL: [.18, -.95, .25], aR: [-.35, -.93, .0], fR: [-.18, -.95, .25], tL: 0, tR: 0, oL: .05, oR: .05, kL: .05, kR: .05, hL: 0, hR: 0 }, o);
const POSE = {
  idle: P({ y: -.02, tL: -.08, tR: .10, oL: .10, oR: .10, kL: .10, kR: .14 }),
  charge: P({ y: -.16, lean: .06, sp: -.10, hp: -.12, aL: [.72, -.62, -.10], fL: [.28, .10, .85], aR: [-.72, -.62, -.10], fR: [-.28, .10, .85], tL: -.42, tR: -.30, oL: .34, oR: .34, kL: .80, kR: .72, hL: -.5, hR: -.5 }),
  palmR: P({ y: -.12, lean: .20, yaw: .0, sy: .55, hy: -.45, aR: [-.10, -.06, 1], fR: [.02, .06, 1], aL: [.55, -.55, -.5], fL: [.2, -.25, .7], tL: -.65, tR: .45, kL: .72, kR: .35, oL: .1, oR: .1, hR: -1.35 }),
  palmL: P({ y: -.12, lean: .20, sy: -.55, hy: .45, aL: [.10, -.06, 1], fL: [-.02, .06, 1], aR: [-.55, -.55, -.5], fR: [-.2, -.25, .7], tR: -.65, tL: .45, kR: .72, kL: .35, oL: .1, oR: .1, hL: -1.35 }),
  gather: P({ y: -.18, lean: .05, sy: -.75, hy: .7, aL: [.10, -.62, .50], fL: [-.80, -.25, -.1], aR: [-.60, -.60, -.35], fR: [-.15, -.45, .5], tL: -.50, tR: .30, kL: .70, kR: .50, oL: .2, oR: .25 }),
  beam: P({ y: -.20, lean: .16, aL: [.16, -.10, 1], fL: [-.20, .05, 1], aR: [-.16, -.10, 1], fR: [.20, .05, 1], tL: -.72, tR: .55, kL: .85, kR: .40, oL: .16, oR: .20, hL: -1.35, hR: -1.35 }),
  air: P({ lean: .12, hp: -.1, aL: [.85, -.35, -.25], fL: [.75, -.35, .1], aR: [-.85, -.35, -.25], fR: [-.75, -.35, .1], tL: -.55, tR: .12, kL: 1.0, kR: .55, oL: .08, oR: .08 }),
  ascend: P({ y: .0, lean: -.16, sp: -.22, hp: -.45, aL: [.80, .45, .05], fL: [.62, .78, .1], aR: [-.80, .45, .05], fR: [-.62, .78, .1], tL: -.10, tR: .16, kL: .28, kR: .55, oL: .06, oR: .06 }),
  hurt: P({ lean: -.25, sp: -.2, hp: .3, aL: [.7, -.3, .5], fL: [.3, .2, .8], aR: [-.7, -.3, .5], fR: [-.3, .2, .8], tL: .2, tR: -.35, kL: .5, kR: .5 }),
  down: P({ y: -.62, lean: .75, sp: .3, hp: .5, aL: [.3, -.9, .2], fL: [.1, -.9, .3], aR: [-.3, -.9, .2], fR: [-.1, -.9, .3], tL: -1.6, tR: -.3, kL: 1.9, kR: 1.9, oL: .1, oR: .1 }),
};
const blend = (o, p, t) => { if (t <= 0) return o; for (const k in o) { const x = o[k], y = p[k]; if (typeof x === 'number') o[k] = lerp(x, y, t); else for (let i = 0; i < 3; i++) x[i] = lerp(x[i], y[i], t); } return o; };
const copy = p => { const o = {}; for (const k in p) o[k] = typeof p[k] === 'number' ? p[k] : p[k].slice(); return o; };

export class Hero {
  static async load(A) { const d = await loadBin(`${A}/hero.bin`); return new Hero(d); }
  constructor(d) {
    this.root = new THREE.Group(); this.B = {}; this.rest = {}; const bones = [], inv = [];
    for (const k of d.extra.bones) { const o = new THREE.Bone(), t = V(...k.t); o.name = k.n; this.B[k.n] = o; this.rest[k.n] = t; bones.push(o); inv.push(new THREE.Matrix4().makeTranslation(-t.x, -t.y, -t.z)); if (k.p < 0) { this.root.add(o); o.position.copy(t); } else { bones[k.p].add(o); o.position.copy(t).sub(this.rest[d.extra.bones[k.p].n]); } }
    this.u = { uGlow: { value: 0 }, uFlash: { value: 0 }, uDissolve: { value: 0 }, uTime: { value: 0 }, uCol: { value: new THREE.Color(0x5fd0ff) } };
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, metalness: 0, side: THREE.DoubleSide }), u = this.u;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; varying vec3 vObj; varying vec4 vAux;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvObj = position; vAux = aux;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uGlow, uFlash, uDissolve, uTime; uniform vec3 uCol; varying vec3 vObj; varying vec4 vAux;\n${NOISE}\n${CLOTH}`)
        .replace('#include <color_fragment>', `float kind = 0.; diffuseColor.rgb = cloth(vObj, floor(vColor.a * 255. + .5), pow(vColor.rgb, vec3(2.2)), vAux.x, kind); float weave = .94 + .06 * sin(vObj.x * 1500.) * sin(vObj.y * 1500.); diffuseColor.rgb *= weave * (.9 + .2 * dn(vObj * 14.)); diffuseColor.a = 1.; float gEdge = 0.;
          if (uDissolve > .001) { float n = dn(vObj * 9.) * .5 + dn(vObj * 27.) * .25 + vObj.y * .25; float k = n - uDissolve * 1.3 + .08; if (k < 0.) discard; gEdge = smoothstep(.12, 0., k); }`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = kind > .9 ? .28 : (kind > .4 ? .38 : (kind > .2 ? .55 : .80));').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = kind > .9 ? .95 : 0.;')
        .replace('#include <emissivemap_fragment>', `float rim = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.5); float fl = dn(vObj * 7. - vec3(0, uTime * 3., 0));
          totalEmissiveRadiance += uCol * (rim * (.03 + uGlow * 2.6 * fl) + uGlow * .10) + vec3(1.) * uFlash + mix(uCol, vec3(1., .8, .4), .5) * gEdge * 14.; `);
    };
    this.mesh = new THREE.SkinnedMesh(d.geo.hero, m); this.mesh.bind(this.skel = new THREE.Skeleton(bones, inv), new THREE.Matrix4()); this.mesh.bindMode = 'detached'; this.mesh.bindMatrixInverse.identity(); this.mesh.frustumCulled = false; this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.updateMatrixWorld = () => { }; this.scene = null;
    this.D = { L: V(.62, -.785, 0).normalize(), R: V(-.62, -.785, 0).normalize() };
    this.cur = copy(POSE.idle); this.time = 0; this.phase = 0; this.w = { run: 0, air: 0, charge: 0, beam: 0, gather: 0, ascend: 0, down: 0 }; this.act = null; this.hurtT = 0; this.vel = V(); this.turn = 0;
    // โซ่ผ้า/ผม
    this.ch = [this.chain(['hair0', 'hair1', 'hair2', 'hair3'], 'head', 7, .5)];
    for (const s of ['FL', 'FR', 'BL', 'BR']) this.ch.push(this.chain([0, 1, 2].map(i => 'sk' + s + i), 'hips', 26, .5, 'thigh' + s[1], s[0] === 'F'));
    for (const s of 'LR') this.ch.push(this.chain([0, 1, 2].map(i => 'rib' + s + i), 'hips', 9, .7, 'thigh' + s, true));
    this.wind = V(.6, 0, .3); this.palm = { L: V(), R: V() }; this.up = 0;
  }
  add(scene) { scene.add(this.root, this.mesh); return this; }
  set visible(v) { this.root.visible = this.mesh.visible = v; } get visible() { return this.mesh.visible; }
  chain(ns, par, stiff, grav, leg, front) {
    const pts = ns.map(n => this.rest[n].clone()), last = pts.length - 1; pts.push(pts[last].clone().multiplyScalar(2).sub(pts[last - 1])); const L = [], dir = [];
    for (let i = 0; i < ns.length; i++) { const d = pts[i + 1].clone().sub(pts[i]); L.push(d.length()); dir.push(d.normalize()); } return { ns, par, stiff, grav, leg, front, L, dir, p: pts.map(p => p.clone()), v: pts.map(() => V()), init: false };
  }
  /** เล่นท่าโจมตีครั้งเดียว */
  play(name, dur, hold = .5) { this.act = { name, t: 0, dur, hold }; }
  update(dt, st) { // st: {speed, grounded, charge, beam, gather, ascend, down, vy}
    this.time += dt; this.u.uTime.value = this.time; const w = this.w, t = this.time; const W = (k, on, s = 10) => w[k] = damp(w[k], +on, s, dt);
    W('run', st.grounded ? clamp(st.speed / 7) : 0); W('air', !st.grounded, 9); W('charge', !!st.charge); W('beam', !!st.beam, 16); W('gather', !!st.gather, 14); W('ascend', !!st.ascend, 4); W('down', !!st.down, 6);
    this.phase += dt * lerp(5.5, 11.2, clamp(st.speed / 9)); const o = copy(POSE.idle), f = this.phase, s = Math.sin(f), br = Math.sin(t * 1.9);
    o.sp += br * .018; o.y += br * .004; o.aL[0] += br * .02; o.aR[0] -= br * .02;
    if (w.run > .01) { // วิ่ง
      const g = P({ y: -.05 + Math.abs(Math.cos(f)) * .05, lean: .20, sp: .06, yaw: s * .12, sy: -s * .30, hy: s * .16, hp: -.12, tL: -s * .92 - .18, tR: s * .92 - .18, kL: .28 + 1.35 * Math.pow(Math.max(0, Math.cos(f - .35) * .5 + .5), 2.), kR: .28 + 1.35 * Math.pow(Math.max(0, -Math.cos(f - .35) * .5 + .5), 2.), oL: .02, oR: .02,
        aL: [.34, -.80, s * .85 - .12], fL: [.02, -.42 + s * .28, .75 + s * .35], aR: [-.34, -.80, -s * .85 - .12], fR: [-.02, -.42 - s * .28, .75 - s * .35] }); blend(o, g, w.run);
    }
    blend(o, POSE.air, w.air); if (w.air > .1) { o.tL += Math.sin(t * 2.1) * .06 * w.air; o.lean += clamp(st.speed / 30) * .5 * w.air; }
    blend(o, POSE.charge, w.charge); if (w.charge > .1) { const j = Math.sin(t * 47) * .008 * w.charge; o.y += j; o.sp += j; }
    blend(o, POSE.gather, w.gather); blend(o, POSE.beam, w.beam); if (w.beam > .1) o.y += Math.sin(t * 53) * .006 * w.beam; blend(o, POSE.ascend, w.ascend);
    if (this.act) { const A = this.act; A.t += dt; const k = A.t / A.dur; if (k >= 1) this.act = null; else blend(o, POSE[A.name], Math.min(ss(0, .16, k), 1 - ss(A.hold, 1, k))); }
    if (this.hurtT > 0) { this.hurtT -= dt; blend(o, POSE.hurt, ss(0, .25, this.hurtT)); } blend(o, POSE.down, w.down);
    this.apply(o, dt);
  }
  apply(o, dt) {
    const B = this.B, r = (n, x, y, z) => B[n].quaternion.setFromEuler(e.set(x, y, z, 'YXZ'));
    B.hips.position.copy(this.rest.hips); B.hips.position.y += o.y; r('hips', o.lean * .5, o.yaw, o.roll); r('spine', o.lean * .35 + o.sp * .5, o.sy * .45 - o.yaw * .5, 0); r('chest', o.lean * .15 + o.sp * .5, o.sy * .55 - o.yaw * .5, 0); r('neck', o.hp * .4 - o.lean * .4, o.hy * .4, 0); r('head', o.hp * .6 - o.lean * .4, o.hy * .6, 0);
    for (const s of ['L', 'R']) {
      const D = this.D[s]; q.setFromUnitVectors(D, a.set(...o['a' + s]).normalize()); B['arm' + s].quaternion.copy(q); q2.setFromUnitVectors(D, a.set(...o['f' + s]).normalize()); B['fore' + s].quaternion.copy(q).invert().multiply(q2);
      a.set(0, 0, 1).cross(D).normalize(); B['hand' + s].quaternion.setFromAxisAngle(a, (s === 'L' ? -1 : 1) * o['h' + s] * -.95);
      const g = s === 'L' ? 1 : -1, tp = o['t' + s] - o.lean * .5; r('thigh' + s, tp, 0, g * o['o' + s]); r('shin' + s, o['k' + s], 0, 0); r('foot' + s, -(tp + o['k' + s]) * .55 - .02, 0, -g * o['o' + s]);
    }
    this.root.updateMatrixWorld(true); this.cloth(dt); for (const s of ['L', 'R']) this.palm[s].copy(this.D[s]).multiplyScalar(.12).applyMatrix4(B['hand' + s].matrixWorld);
  }
  cloth(dt) {
    const n = Math.max(1, Math.min(4, Math.ceil(dt / .012))), h = Math.min(dt, .05) / n;
    for (const C of this.ch) {
      const par = this.B[C.par]; par.getWorldQuaternion(q); if (C.leg) { q2.copy(this.B[C.leg].quaternion); const p = 2 * Math.atan2(q2.x, q2.w), k = C.front ? Math.min(p, .05) : Math.max(p, -.05); q.multiply(q2.setFromAxisAngle(a.set(1, 0, 0), k * .92)); }
      const p = C.p; this.B[C.ns[0]].getWorldPosition(p[0]); const sc = this.root.scale.y;
      if (!C.init || p[0].distanceTo(C.l0 || p[0]) > 3) { for (let i = 1; i < p.length; i++) { p[i].copy(C.dir[i - 1]).applyQuaternion(q).multiplyScalar(C.L[i - 1] * sc).add(p[i - 1]); C.v[i].set(0, 0, 0); } C.init = true; } (C.l0 ??= V()).copy(p[0]);
      for (let k = 0; k < n; k++) for (let i = 1; i < p.length; i++) {
        const v = C.v[i], L = C.L[i - 1] * sc; a.copy(C.dir[i - 1]).applyQuaternion(q).multiplyScalar(L).add(p[i - 1]); b.copy(a).sub(p[i]).multiplyScalar(C.stiff * 14 / (i * .7 + .6)); b.y -= 9.8 * C.grav - this.up * 26; const wv = Math.sin(this.time * 2.7 + i * 1.3 + p[i].x * 2) * .5 + .7; b.addScaledVector(this.wind, wv * (C.leg ? 1.2 : 3));
        v.addScaledVector(b, h).multiplyScalar(Math.exp(-(C.leg ? 7 : 4.2) * h)); c.copy(p[i]); p[i].addScaledVector(v, h); a.copy(p[i]).sub(p[i - 1]).setLength(L).add(p[i - 1]); v.addScaledVector(b.copy(a).sub(p[i]), .9 / h * .5); p[i].copy(a); if (v.lengthSq() > 900) v.setLength(30);
      }
      for (let i = 0; i < C.ns.length; i++) { const o = this.B[C.ns[i]]; o.parent.getWorldQuaternion(q2); a.copy(p[i + 1]).sub(p[i]).applyQuaternion(q2.invert()).normalize(); o.quaternion.setFromUnitVectors(C.dir[i], a); o.updateMatrixWorld(true); }
    }
  }
}

// ------------------------------------------------------------------ ภูตเงา
let WG;
export async function loadWraith(A) { WG = (await loadBin(`${A}/wraith.bin`)).geo.wraith; }
export function makeWraith(col = 0x9b3dff, scale = 1) {
  const u = { uTime: { value: Math.random() * 9 }, uCol: { value: new THREE.Color(col) }, uDis: { value: 1 }, uFlash: { value: 0 }, uAtk: { value: 0 }, uLean: { value: 0 } }, m = new THREE.MeshStandardMaterial({ color: 0x15131c, roughness: .85, side: THREE.DoubleSide });
  const warp = `float fl = aux.x; transformed.xz += fl * fl * vec2(sin(uTime * 3.3 + position.y * 5. + position.x * 4.), cos(uTime * 2.7 + position.y * 4.6)) * .10; transformed.z -= fl * fl * uLean * .8; if (abs(position.x) > .3) { float k = smoothstep(1.4, 1.1, position.y); transformed.y += k * (sin(uTime * 2.2 + sign(position.x)) * .05 + uAtk * .55); transformed.z += k * uAtk * .35 * (sign(position.x) > 0. ? 1. : .4); }`;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; uniform float uTime, uAtk, uLean; varying vec4 vAux; varying vec3 vObj;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvAux = aux; vObj = position; ${warp}`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uTime, uDis, uFlash, uAtk; uniform vec3 uCol; varying vec4 vAux; varying vec3 vObj;\n${NOISE}`)
      .replace('#include <map_fragment>', `float n = dn(vObj * vec3(5., 3., 5.) + vec3(0, uTime * .9, 0)) * .65 + dn(vObj * 13. + vec3(0, uTime * 1.6, 0)) * .35; float k = n + .10 - max(smoothstep(.75, .1, vObj.y) * .62, uDis * 1.25); if (k < 0.) discard; float ed = smoothstep(.10, 0., k); diffuseColor.rgb *= vAux.y * (.6 + .8 * dn(vObj * 22.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .38, .33), vAux.w); diffuseColor.rgb *= 1. - vAux.z;`)
      .replace('#include <emissivemap_fragment>', `float rim = pow(1. - clamp(abs(dot(normal, normalize(vViewPosition))), 0., 1.), 2.2); vec2 ey = vec2(abs(vObj.x) - .052, vObj.y - 1.695 - abs(vObj.x) * .35); float eye = vAux.z * smoothstep(1., .1, length(ey / vec2(.036, .017)));
        totalEmissiveRadiance += uCol * (rim * .22 * (1. - vAux.z) + ed * (1.2 + uDis * 6.) + eye * 16.) + uCol * vAux.w * uAtk * 1.5 + vec3(1.) * uFlash;`);
  }; m.customProgramCacheKey = () => 'wraith';
  const o = new THREE.Mesh(WG, m); o.castShadow = true; o.scale.setScalar(scale); o.u = u; return o;
}
