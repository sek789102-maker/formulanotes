import * as THREE from 'three';
import { damp, clamp, lerp, ss, loadBin, loadTex } from './util.js';

const V = () => new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const _t = V(), _u = V(), _x = V(), _a = V(), _b = V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

/** ข้อมูลที่ใช้ร่วมกันทุกตัว (geometry + texture) */
export class DragonAsset {
  static async load(kind, A) {
    const small = kind === 'drake', d = await loadBin(`${A}/${kind}.bin`), s = small ? 'small' : '', o = new DragonAsset();
    const [bc, bn, hc, hn, pal] = await Promise.all([loadTex(`${A}/${s}body_color.webp`, { srgb: true, repeat: true }), loadTex(`${A}/${s}body_normal.webp`, { repeat: true }),
      loadTex(`${A}/${s}head_color.webp`, { srgb: true }), loadTex(`${A}/${s}head_normal.webp`), loadTex(`${A}/palette_color.webp`, { srgb: true })]);
    return Object.assign(o, { small, ...d, tex: { bc, bn, hc, hn, pal } });
  }
}

export class Dragon {
  /** skin: 'azure' (สีเดิมของโมเดล) | 'shadow' (มังกรอสูร) */
  constructor(asset, { scale = 1, skin = 'azure' } = {}) {
    const { extra: E, geo, tex } = asset; this.asset = asset; this.E = E; this.scale = scale; this.nb = E.nb; this.len = E.length * scale; this.seg = this.len / (E.nb - 1);
    this.root = new THREE.Group(); this.root.matrixAutoUpdate = false;
    this.u = { uTime: { value: 0 }, uPulse: { value: 0 }, uGlow: { value: 0 }, uDissolve: { value: 0 }, uFlash: { value: 0 }, uSway: { value: 1 }, uEye: { value: 1 }, uNear: { value: 8 },
      uGlowCol: { value: new THREE.Color(skin === 'shadow' ? 0x9a2bff : 0xff7a1c) }, uDark: { value: skin === 'shadow' ? 1 : 0 }, uEdge: { value: new THREE.Color(skin === 'shadow' ? 0xb04bff : 0xffa030) } };
    // กระดูก: 0 หัว, 1 ขากรรไกร, 2.. สันหลัง  (ท่าผูก = ตรงตามแกน z)
    this.bones = []; const inv = [];
    for (let i = 0; i < E.nb + 2; i++) { const b = new THREE.Bone(); b.matrixAutoUpdate = false; b.matrixWorldAutoUpdate = false; this.bones.push(b); inv.push(new THREE.Matrix4().makeTranslation(0, 0, i < 2 ? 0 : (i - 2) * E.length / (E.nb - 1))); }
    this.skel = new THREE.Skeleton(this.bones, inv);
    const mk = (g, p) => {
      const m = new THREE.SkinnedMesh(geo[g], this.mat(p)); m.bind(this.skel, new THREE.Matrix4()); m.bindMode = 'detached'; m.bindMatrixInverse.identity(); m.updateMatrixWorld = () => { }; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; this.root.add(m); return m;
    };
    this.meshes = [mk('body', { map: tex.bc, normalMap: tex.bn, roughness: .36, metalness: .28 }), mk('head', { map: tex.hc, normalMap: tex.hn, roughness: .42, metalness: .18 }), mk('parts', { map: tex.pal, roughness: .5, metalness: .02, side: THREE.DoubleSide })];
    // โซ่สันหลัง
    this.p = []; this.up = []; this.bp = []; for (let i = 0; i < E.nb; i++) { this.p.push(V()); this.up.push(new THREE.Vector3(0, 1, 0)); this.bp.push(V()); }
    this.headQ = new THREE.Quaternion(); this.jaw = .1; this.jawT = .1; this.wave = 1; this.phase = 0; this.time = Math.random() * 10; this.speed = 0;
    this.mouth = V(); this.fwd = new THREE.Vector3(0, 0, 1); this.headPos = V(); this.look = null;
  }
  mat(p) {
    const m = new THREE.MeshStandardMaterial(p); m.normalScale?.set(1.15, 1.15); const u = this.u;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
        attribute vec4 aux; uniform float uTime, uSway; varying vec4 vAux; varying vec3 vObj;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
        vAux = aux; vObj = position; float fl = aux.x;
        if (fl > 0.) { float ph = position.z * .55; transformed += uSway * fl * vec3(sin(uTime * 3.1 + ph) * .16 + sin(uTime * 7.3 + ph * 2.3) * .05, cos(uTime * 2.6 + ph) * .07, -.10 + sin(uTime * 4.1 + ph) * .06); }`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        uniform float uTime, uPulse, uGlow, uDissolve, uFlash, uDark, uEye, uNear; uniform vec3 uGlowCol, uEdge; varying vec4 vAux; varying vec3 vObj;
        float dh(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float dn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(mix(mix(dh(i), dh(i + vec3(1, 0, 0)), f.x), mix(dh(i + vec3(0, 1, 0)), dh(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(dh(i + vec3(0, 0, 1)), dh(i + vec3(1, 0, 1)), f.x), mix(dh(i + vec3(0, 1, 1)), dh(i + vec3(1, 1, 1)), f.x), f.y), f.z); }`)
        .replace('#include <map_fragment>', `
        float dEdge = 0.; { float cd = length(vViewPosition); if (cd < uNear) { float k = smoothstep(uNear * .42, uNear, cd); vec2 q = gl_FragCoord.xy; if (fract(52.9829189 * fract(dot(q, vec2(.06711056, .00583715)))) > k * 1.02) discard; } }
        if (uDissolve > .001) { float n = dn(vObj * 2.3) * .6 + dn(vObj * 6.1) * .4; float k = n * .5 + vAux.y * .9 - uDissolve * 1.5; if (k < -.08) discard; dEdge = smoothstep(.06, -.08, k); }
        #include <map_fragment>
        vec3 alb = diffuseColor.rgb; float lum = dot(alb, vec3(.3, .59, .11));
        if (uDark > .5) { float warm = clamp((alb.r - alb.b) * 1.6, 0., 1.); diffuseColor.rgb = mix(vec3(.012, .012, .02) + lum * vec3(.10, .09, .15), vec3(.15, .008, .045) * (lum * 1.7 + .05), warm); }`)
        .replace('#include <emissivemap_fragment>', `
        float band = pow(max(0., sin(vAux.y * 26. + uTime * 6.)), 8.);
        vec3 V0 = normalize(vViewPosition); float rim = pow(1. - clamp(abs(dot(normal, V0)), 0., 1.), 3.);
        float crack = uDark > .5 ? smoothstep(.10, .0, abs(dn(vObj * 1.7 + vec3(0, 0, uTime * .15)) - .5)) * .9 : 0.;
        totalEmissiveRadiance += uGlowCol * (rim * (.10 + uGlow * 1.6 + uPulse * 1.2) + band * (uPulse * 1.6 + uGlow * .35) * (.3 + lum) + crack * (.5 + uGlow) * (.6 + .4 * sin(uTime * 2. + vObj.z)));
        if (vAux.z > .5) totalEmissiveRadiance += mix(vec3(1., .55, .08), vec3(1., .04, .25), uDark) * (.5 + uEye * 1.4) * smoothstep(.02, .5, lum + .3 * uDark);
        totalEmissiveRadiance += uEdge * dEdge * 9. + vec3(1., .85, .7) * uFlash;`);
    };
    m.customProgramCacheKey = () => 'dragon' + (p.side || 0); return m;
  }
  /** วางมังกรเป็นแนวตรงจากหัว pos ไปด้านหลังทิศ dir */
  reset(pos, dir) { this.fwd.copy(dir).normalize(); for (let i = 0; i < this.nb; i++) { this.p[i].copy(pos).addScaledVector(this.fwd, -i * this.seg); this.up[i].set(0, 1, 0); } this.headQ.setFromUnitVectors(_a.set(0, 0, 1), this.fwd); }
  /** ขดเป็นเกลียวรอบจุด (ใช้ตอนแปลงร่างพุ่งขึ้น) */
  spiral(c, r, a0, y0, pitch) { for (let i = 0; i < this.nb; i++) { const s = i * this.seg, a = a0 - s / Math.hypot(r, pitch), k = s / Math.hypot(r, pitch); this.p[i].set(c.x + Math.cos(a) * r, y0 - k * pitch, c.z + Math.sin(a) * r); this.up[i].set(0, 1, 0); } }
  /** ขยับหัวไปที่ pos หันไปทาง dir แล้วลำตัวตามแบบโซ่ (tractrix) */
  drive(pos, dir, dt, { bank = 0, stiff = .12, floor = null } = {}) {
    const p = this.p, d = this.seg; this.fwd.copy(dir); this.speed = p[0].distanceTo(pos) / Math.max(dt, 1e-3); p[0].copy(pos);
    // คอสองข้อแรกขนานกับหัว ให้ไม่หักงอ
    for (let i = 1; i < this.nb; i++) {
      _t.copy(p[i]).sub(p[i - 1]); if (i < 4) _t.normalize().addScaledVector(this.fwd, -[0, 2.2, .8, .3][i]); else if (stiff) { _a.copy(p[i - 1]).sub(p[i - 2]); _t.normalize().addScaledVector(_a, stiff / d); }
      if (_t.lengthSq() < 1e-8) _t.copy(this.fwd).negate(); _t.normalize(); p[i].copy(p[i - 1]).addScaledVector(_t, d);
      if (floor) { const y = floor(p[i].x, p[i].z) + 1.1 * this.scale; if (p[i].y < y) p[i].y = lerp(p[i].y, y, .5); }
    }
    _t.copy(dir).normalize(); _u.copy(UP).addScaledVector(_t, -UP.dot(_t)); if (_u.lengthSq() < .02) _u.copy(this.up[0]); _u.normalize().applyAxisAngle(_t, bank);
    this.up[0].lerp(_u, 1 - Math.exp(-6 * dt)).normalize();
  }
  /** คำนวณเมทริกซ์กระดูกทุกท่อน */
  pose(dt) {
    this.time += dt; this.u.uTime.value = this.time; this.phase += dt * (1.6 + clamp(this.speed, 0, 40) * .09); this.jaw = damp(this.jaw, this.jawT, 12, dt);
    const { p, up, bp, nb, seg, bones } = this, sc = this.scale, w = this.wave * sc;
    // คลื่นเลื้อย: แอมพลิจูดค่อย ๆ โตจากคอไปหาง
    for (let i = 0; i < nb; i++) {
      const k = i / (nb - 1), amp = w * 1.5 * ss(.04, .45, k) * (1 - .25 * k); _t.copy(p[Math.max(0, i - 1)]).sub(p[Math.min(nb - 1, i + 1)]).normalize();
      if (i) { _u.copy(up[i]).lerp(up[i - 1], 1 - Math.exp(-9 * dt)); _u.y += .05; } else _u.copy(up[0]);
      _u.addScaledVector(_t, -_u.dot(_t)); if (_u.lengthSq() < 1e-4) _u.set(_t.y, _t.z, _t.x).addScaledVector(_t, -(_t.y * _t.x + _t.z * _t.y + _t.x * _t.z)); up[i].copy(_u.normalize());
      _x.crossVectors(_u, _t); const a = this.phase - k * 11.5;
      bp[i].copy(p[i]).addScaledVector(_x, Math.sin(a) * amp).addScaledVector(_u, Math.cos(a * .77 + 1) * amp * .45);
    }
    for (let i = 0; i < nb; i++) {
      _t.copy(bp[Math.max(0, i - 1)]).sub(bp[Math.min(nb - 1, i + 1)]).normalize(); _x.crossVectors(up[i], _t).normalize(); _u.crossVectors(_t, _x);
      const m = bones[i + 2].matrixWorld; m.makeBasis(_x, _u, _t).scale(_a.set(sc, sc, sc)).setPosition(bp[i]);
    }
    // หัว: ตามทิศที่มอง + ส่ายนิด ๆ
    _t.copy(this.look || this.fwd).normalize(); _u.copy(up[0]).addScaledVector(_t, -up[0].dot(_t)).normalize(); _x.crossVectors(_u, _t).normalize(); _u.crossVectors(_t, _x);
    _m.makeBasis(_x, _u, _t); _q.setFromRotationMatrix(_m); _q2.setFromEuler(new THREE.Euler(Math.sin(this.time * 1.7) * .035, Math.sin(this.time * 1.1) * .06, Math.sin(this.time * .9) * .05)); _q.multiply(_q2);
    this.headQ.slerp(_q, 1 - Math.exp(-10 * dt)); this.finishHead(bp[0]);
  }
  finishHead(at) {
    const sc = this.scale, h = this.bones[0].matrixWorld.compose(at, this.headQ, _a.set(sc, sc, sc)), J = this.E.jaw;
    // โมเดลเดิมอ้าปากกว้าง ~36°: jaw 1 = เท่าเดิม, 0 = หุบ
    _m.makeTranslation(J[0], J[1], J[2]).multiply(new THREE.Matrix4().makeRotationX(-(1 - this.jaw) * .47)).multiply(new THREE.Matrix4().makeTranslation(-J[0], -J[1], -J[2]));
    this.bones[1].matrixWorld.multiplyMatrices(h, _m); this.headPos.copy(at); const M = this.E.mouth;
    this.mouth.set(M[0], M[1] * (.55 + .3 * this.jaw), M[2]).applyMatrix4(h);
  }
  /** ท่าขดต้นฉบับของโมเดล ณ ตำแหน่ง at (หน้าแรก / แท่นบูชา) */
  coil(at, yaw, dt, s = 1) {
    this.time += dt; this.u.uTime.value = this.time; this.jaw = damp(this.jaw, this.jawT, 6, dt); const R = new THREE.Matrix4().makeRotationY(yaw).setPosition(at), E = this.E, t = this.time;
    for (let i = 0; i < this.nb; i++) {
      const c = E.coil[i], k = i / (this.nb - 1), up = ss(.42, .0, k), br = Math.sin(t * 1.1 - k * 7); // ช่วงคอโยกตามลมหายใจ
      _m.set(c[3], c[6], c[9], c[0] + (Math.sin(t * .8 - k * 5) * .55 * up + (k > .86 ? Math.sin(t * 1.6) * (k - .86) * 5 : 0)), c[4], c[7], c[10], c[1] + br * .22 * up, c[5], c[8], c[11], c[2] + Math.cos(t * .63 - k * 4) * .45 * up, 0, 0, 0, 1);
      this.bones[i + 2].matrixWorld.multiplyMatrices(R, _m).scale(_a.set(1, 1, 1)); this.p[i].setFromMatrixPosition(this.bones[i + 2].matrixWorld); this.bp[i].copy(this.p[i]);
      this.up[i].set(c[6], c[7], c[8]).transformDirection(R);
    }
    const h = E.headRest; _m.set(h[3], h[6], h[9], 0, h[4], h[7], h[10], 0, h[5], h[8], h[11], 0, 0, 0, 0, 1); _q.setFromRotationMatrix(_m); _q2.setFromAxisAngle(UP, yaw + Math.sin(t * .5) * .12); this.headQ.copy(_q2.multiply(_q));
    this.fwd.set(0, 0, 1).applyQuaternion(this.headQ); this.finishHead(this.bp[0]);
  }
  set visible(v) { this.root.visible = v; } get visible() { return this.root.visible; }
}
