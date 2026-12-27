import * as THREE from 'three';
import { loadBin, loadTex, mulberry, ss, lerp, TAU, clamp } from './util.js';
import { NOISE } from './hero.js';

export const SUN = new THREE.Vector3(-.80, .36, -.44).normalize();
const sunG = `vec3(${SUN.x.toFixed(4)}, ${SUN.y.toFixed(4)}, ${SUN.z.toFixed(4)})`;
const CLOUD_Y = -40;

// หมอกตามความสูง + แสงอาทิตย์กระเจิง ใช้กับวัสดุทุกชนิดในเกม
export const FOG_FN = `
  vec3 applyFog(vec3 col, vec3 wd, vec3 cam, vec3 fc, float den) {
    float d = length(wd); vec3 dir = wd / max(d, 1e-4); float dy = abs(dir.y) < 1e-3 ? 1e-3 : dir.y;
    float hb = exp(-(cam.y + 30.) / 8.) * 8. / dy * (1. - exp(-clamp(d * dy / 8., -40., 40.))) * .030;
    float a = 1. - exp(-(d * den + clamp(hb, 0., 40.))); float s = pow(max(dot(dir, ${sunG}), 0.), 6.);
    vec3 f = mix(fc, fc * vec3(2.0, 1.28, .70), s * .85); return mix(col, f, a); }`;
THREE.ShaderChunk.fog_pars_vertex = '#ifdef USE_FOG\nvarying vec3 vFogPos;\n#endif';
THREE.ShaderChunk.fog_vertex = '#ifdef USE_FOG\nvFogPos = mvPosition.xyz;\n#endif';
THREE.ShaderChunk.fog_pars_fragment = `#ifdef USE_FOG\nvarying vec3 vFogPos; uniform vec3 fogColor; uniform float fogDensity;\n${FOG_FN}\n#endif`;
THREE.ShaderChunk.fog_fragment = '#ifdef USE_FOG\ngl_FragColor.rgb = applyFog(gl_FragColor.rgb, (vec4(vFogPos, 0.) * viewMatrix).xyz, cameraPosition, fogColor, fogDensity);\n#endif';

export class World {
  static async load(A, Q) {
    const w = new World(); w.Q = Q; const T = (n, o) => loadTex(`${A}/${n}.webp`, o), rep = { repeat: true, aniso: Q.aniso }, c = { ...rep, srgb: true };
    const [d, ped, noise, rc, rn, gc, gn, pc, pn, leaf] = await Promise.all([loadBin(`${A}/world.bin`), loadBin(`${A}/pedestal.bin`), T('noise', rep), T('rock_c', c), T('rock_n', rep), T('grass_c', c), T('grass_n', rep), T('pave_c', c), T('pave_n', rep), T('leaf', { srgb: true, aniso: 2 })]);
    Object.assign(w, { d, ped, tex: { noise, rc, rn, gc, gn, pc, pn, leaf } }); w.H = d.geo.height.attributes.h.array; w.edge = d.extra.edge; return w;
  }
  height(x, z) { const g = 128, s = 110, u = clamp((x + s) / (2 * s) * (g - 1), 0, g - 1.001), v = clamp((z + s) / (2 * s) * (g - 1), 0, g - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, H = this.H; return lerp(lerp(H[j * g + i], H[j * g + i + 1], a), lerp(H[(j + 1) * g + i], H[(j + 1) * g + i + 1], a), b); }
  edgeR(x, z) { let t = Math.atan2(z, x) / TAU * 128; if (t < 0) t += 128; const i = t | 0; return lerp(this.edge[i % 128], this.edge[(i + 1) % 128], t - i); }
  /** พื้นสำหรับลำตัวมังกร: นอกหน้าผาไม่มีพื้น */
  floor = (x, z) => Math.hypot(x, z) < this.edgeR(x, z) ? this.height(x, z) : -60;

  build(scene, renderer) {
    this.scene = scene; const U = this.u = { uTime: { value: 0 }, uStorm: { value: 0 }, uFlash: { value: 0 }, tNoise: { value: this.tex.noise }, uBagua: { value: 0 }, uBCol: { value: new THREE.Color(0x4fc8ff) } };
    scene.fog = new THREE.FogExp2(0xffffff, .0014); this.fogA = new THREE.Color(.62, .56, .60); this.fogB = new THREE.Color(.105, .11, .165);
    this.sky(); this.light(); this.terrain(); this.arch(); this.trees(); this.sea(); this.pedestal();
    // แสงแวดล้อมจากท้องฟ้าจริงของฉาก (ปกติ/พายุ)
    const pm = new THREE.PMREMGenerator(renderer), es = new THREE.Scene(), m = this.skyM.clone(); m.uniforms = { ...U, uStorm: { value: 0 }, uFlash: { value: 0 }, uEnv: { value: 1 } }; es.add(new THREE.Mesh(this.skyMesh.geometry, m)); this.env = pm.fromScene(es, .02, 1, 5000).texture; scene.environment = this.env; this.setStorm(0);
  }
  sky() {
    this.skyM = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { ...this.u, uEnv: { value: 0 } }, vertexShader: 'varying vec3 vD; void main() { vD = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.); gl_Position = p.xyww; }',
      fragmentShader: `varying vec3 vD; uniform float uTime, uStorm, uFlash, uEnv; uniform sampler2D tNoise;
        float cl(vec2 p) { return texture2D(tNoise, p).r * .62 + texture2D(tNoise, p * 2.7 + .31).r * .26 + texture2D(tNoise, p * 6.1 + .7).b * .12; }
        void main() { vec3 d = normalize(vD), S = ${sunG}; float y = max(d.y, 0.), sd = max(dot(d, S), 0.);
          vec3 zen = mix(vec3(.10, .21, .46), vec3(.018, .022, .045), uStorm), hor = mix(vec3(.66, .57, .58), vec3(.10, .105, .16), uStorm); vec3 c = mix(hor, zen, 1. - exp(-y * 3.4));
          c += (1. - uStorm * .93) * (vec3(1., .50, .20) * pow(sd, 5.) * .62 * exp(-y * 1.3) + vec3(1., .72, .42) * pow(sd, 48.) * .9 + vec3(1., .85, .62) * smoothstep(.99965, .99985, sd) * 42. * (1. - uEnv * .7));
          if (d.y > .0) { vec2 p = d.xz / (d.y + .13) * .055 + uTime * vec2(.0011, .0006) * (1. + uStorm * 7.); float n = cl(p), l = cl(p + S.xz * .012); float cov = mix(.50, .30, uStorm), a = smoothstep(cov, cov + .26, n) * smoothstep(.0, .16, d.y); float sh = clamp(.55 + (n - l) * 4.2, 0., 1.);
            vec3 lit = mix(vec3(1.02, .80, .66), vec3(.15, .155, .21), uStorm), dk = mix(vec3(.42, .38, .50), vec3(.022, .024, .042), uStorm); vec3 cc = mix(dk, lit, sh) + vec3(1., .55, .25) * pow(sd, 7.) * (1. - a * .5) * (1. - uStorm) * .9; cc += uFlash * vec3(.75, .85, 1.3) * smoothstep(.35, .75, texture2D(tNoise, p * .8 + .5).r) * 2.6; c = mix(c, cc, a * .92); }
          else c = mix(c, hor * mix(vec3(1.05), vec3(.9), uStorm), smoothstep(0., -.12, d.y)) * (uEnv > .5 ? mix(1., .62, smoothstep(0., -.6, d.y)) : 1.);
          gl_FragColor = vec4(c, 1.); }` });
    this.skyMesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 20), this.skyM); this.skyMesh.frustumCulled = false; this.skyMesh.renderOrder = 10; this.scene.add(this.skyMesh);
  }
  light() {
    const l = this.sun = new THREE.DirectionalLight(0xffc890, 3.6), q = this.Q; l.castShadow = q.shadow > 0; if (q.shadow) { l.shadow.mapSize.set(q.shadow, q.shadow); l.shadow.bias = -.0006; l.shadow.normalBias = .06; const c = l.shadow.camera; c.left = c.bottom = -34; c.right = c.top = 34; c.near = 10; c.far = 220; l.shadow.radius = 2.2; }
    this.scene.add(l, l.target); this.hemi = new THREE.HemisphereLight(0xa9c4ff, 0x6b5a48, .35); this.scene.add(this.hemi);
    this.pts = []; for (let i = 0; i < 3; i++) { const p = new THREE.PointLight(0xffffff, 0, 60, 1.6); this.scene.add(p); this.pts.push(p); p.userData = { t: 0, d: 1, i: 0 }; }
  }
  /** แสงวาบจากพลัง */
  flash(pos, color, intensity, dur, range = 60) { const p = this.pts.reduce((a, b) => (b.userData.i * b.userData.t < a.userData.i * a.userData.t ? b : a)); p.position.copy(pos); p.color.set(color); p.distance = range; Object.assign(p.userData, { t: 1, d: dur, i: intensity }); return p; }
  focus(p, r = 34) { const l = this.sun, s = r / (this.Q.shadow || 1024) * 4, tx = Math.round(p.x / s) * s, tz = Math.round(p.z / s) * s, ty = Math.round(p.y / s) * s; l.target.position.set(tx, ty, tz); l.position.set(tx, ty, tz).addScaledVector(SUN, 110); const c = l.shadow.camera; if (c.right !== r) { c.left = c.bottom = -r; c.right = c.top = r; c.updateProjectionMatrix(); } }

  terrain() {
    const T = this.tex, U = this.u; const mk = pave => {
      const m = new THREE.MeshStandardMaterial({ roughness: 1 }); if (pave) m.defines = { ...m.defines, PAVE: 1 };
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, U, { tRc: { value: T.rc }, tRn: { value: T.rn }, tGc: { value: T.gc }, tGn: { value: T.gn }, tPc: { value: T.pc }, tPn: { value: T.pn } });
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 ao; varying vec3 vW, vWN; varying float vAo;').replace('#include <project_vertex>', `#include <project_vertex>
          vec4 wp0 = vec4(transformed, 1.); vec3 wn0 = objectNormal;\n#ifdef USE_INSTANCING\nwp0 = instanceMatrix * wp0; wn0 = mat3(instanceMatrix) * wn0;\n#endif\nvW = (modelMatrix * wp0).xyz; vWN = normalize(mat3(modelMatrix) * wn0); vAo = ao.x;`);
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vW, vWN; varying float vAo; uniform sampler2D tRc, tRn, tGc, tGn, tPc, tPn, tNoise; uniform float uBagua, uTime; uniform vec3 uBCol; vec3 gN; float gR, gE;
          float ln2(float d, float w) { float a = fwidth(d) + 1e-5; return 1. - smoothstep(w - a, w + a, abs(d)); }`)
          .replace('#include <map_fragment>', `vec3 wn = normalize(vWN); vec4 nz = texture2D(tNoise, vW.xz * .013); float k = smoothstep(.55, .80, wn.y + (nz.r - .5) * .35 + (texture2D(tNoise, vW.xz * .09).g - .3) * .12);
            float bx = smoothstep(.35, .65, abs(wn.x) / (abs(wn.x) + abs(wn.z) + 1e-4)); vec2 ux = vW.zy * .085, uz = vW.xy * .085; vec3 rc = mix(texture2D(tRc, uz).rgb, texture2D(tRc, ux).rgb, bx) * mix(.75, 1.25, texture2D(tNoise, (vW.xy + vW.zy) * .011).r) * 1.25; vec3 rn = mix(texture2D(tRn, uz).xyz, texture2D(tRn, ux).xyz, bx) * 2. - 1.;
            vec3 rN = normalize(wn + (bx > .5 ? vec3(0., rn.y, rn.x) : vec3(rn.x, rn.y, 0.)) * 1.1); vec3 gc = texture2D(tGc, vW.xz * .13).rgb * mix(vec3(.62, .78, .55), vec3(1.25, 1.05, .72), nz.g) * mix(1.25, 1.75, texture2D(tNoise, vW.xz * .037).r); vec3 gn = texture2D(tGn, vW.xz * .13).xyz * 2. - 1.; vec3 gNn = normalize(wn + vec3(gn.x, 0., -gn.y) * .9);
            vec3 col = mix(rc, gc, k); gN = normalize(mix(rN, gNn, k)); gR = mix(.88, .97, k); gE = 0.;
            #ifdef PAVE
            float r = length(vW.xz), pv = 1. - smoothstep(26.0, 26.5, r + (nz.b - .5) * .8); if (r < 48.) { float path = (1. - smoothstep(3.2, 3.6, abs(vW.x) + (nz.b - .5) * .7)) * step(20., r) * step(0., vW.y + .6); pv = max(pv, path * (1. - smoothstep(40., 46., r))); }
            { float a = atan(vW.x, -vW.z); vec2 pu = vW.xz / 7.2; vec3 pc = texture2D(tPc, pu).rgb * 1.12, pn = texture2D(tPn, pu).xyz * 2. - 1.; float g = 0., dk = 0.;
              g = max(ln2(r - 25.2, .07), ln2(r - 22.8, .05)); g = max(g, ln2(r - 24. - .55 * sin(a * 40.), .06)); g = max(g, max(ln2(r - 12.6, .06), ln2(r - 7.6, .06))); dk = step(22.8, r) * step(r, 25.2) * .35 + step(7.6, r) * step(r, 12.6) * .22;
              float o = floor(a / .7853982 + .5), da = a - o * .7853982; float idx = mod(o + 8., 8.); vec2 q = vec2(r * sin(da), r * cos(da) - 10.1); float bar = 0.; for (int i = 0; i < 3; i++) { float yb = q.y - (float(i) - 1.) * .85; float bit = mod(floor(idx / pow(2., float(i))), 2.); float s1 = step(abs(yb), .24) * step(abs(q.x), 1.6) * (bit > .5 ? 1. : step(.24, abs(q.x))); bar = max(bar, s1); } g = max(g, bar);
              vec2 c = vW.xz / 6.2; float yy = 0.; { float s = step(0., c.x); float d1 = length(c - vec2(0., .5)), d2 = length(c + vec2(0., .5)); s = d1 < .5 ? 1. : (d2 < .5 ? 0. : s); if (d1 < .13) s = 0.; if (d2 < .13) s = 1.; yy = s; } float inC = step(length(c), 1.); g = max(g, ln2(length(c) - 1., .012)); pc = mix(pc, mix(vec3(.055, .06, .07), vec3(.66, .63, .57), yy) * (.55 + .8 * dot(pc, vec3(.5))), inC * .86); pc *= 1. - dk;
              float gm = g * step(r, 26.); pc = mix(pc, vec3(.60, .38, .12), gm * .85); float wear = texture2D(tNoise, vW.xz * .05).r; pc *= .75 + .5 * wear; col = mix(col, pc, pv); gN = normalize(mix(gN, normalize(vec3(pn.x * .9, 1., -pn.y * .9)), pv)); gR = mix(gR, mix(.62, .34, gm) + wear * .15 - .1, pv); gE = (gm * (.55 + .45 * sin(r * 2.2 - uTime * 7.)) + inC * yy * .12) * pv; }
            #endif
            diffuseColor.rgb = col * mix(1., vAo, .85);`)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <normal_fragment_maps>', 'normal = normalize((viewMatrix * vec4(gN, 0.)).xyz);').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += uBCol * gE * uBagua * 5.;');
      }; m.customProgramCacheKey = () => 'terr' + pave; return m;
    };
    const G = this.d.geo, a = this.mesa = new THREE.Mesh(G.mesa, mk(true)); a.receiveShadow = true; this.scene.add(a);
    // เสาหินปูนรอบ ๆ
    const m2 = mk(false), R = mulberry(77), sets = [[], [], [], []]; this.pillars = []; const fix = [[-118, -96, 3, 1.0, 10], [128, -84, 1, 1.05, 22], [-142, 34, 0, 1.1, 34], [112, 74, 2, 1.2, 16], [30, -168, 1, 1.1, 58], [-58, -186, 3, 1.05, 72], [-86, 128, 1, 1., 12], [44, 152, 0, 1.1, 26]];
    for (const f of fix) this.pillars.push({ x: f[0], z: f[1], v: f[2], s: f[3], y: f[4], r: [16, 24, 12, 34][f[2]] * f[3] });
    let n = 0; while (this.pillars.length < 44 && n++ < 4000) { const r = 150 + Math.pow(R(), .8) * 520, t = R() * TAU, v = R() * 4 | 0, s = .8 + R() * .9 + (r > 380 ? .7 : 0), o = { x: Math.cos(t) * r, z: Math.sin(t) * r, v, s, y: -14 + R() * 84 + r * .05, r: [16, 24, 12, 34][v] * s }; if (this.pillars.every(p => Math.hypot(p.x - o.x, p.z - o.z) > (p.r + o.r) * 1.35)) this.pillars.push(o); }
    for (const p of this.pillars) { p.rot = R() * TAU; sets[p.v].push(p); }
    const M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0); sets.forEach((l, i) => { const I = new THREE.InstancedMesh(G['pillar' + i], m2, l.length); l.forEach((p, k) => I.setMatrixAt(k, M.compose(new THREE.Vector3(p.x, p.y, p.z), q.setFromAxisAngle(Y, p.rot), new THREE.Vector3(p.s, p.s, p.s)))); I.computeBoundingSphere(); this.scene.add(I); });
    // แนวเขาไกล ๆ เป็นชั้น ๆ
    for (let L = 0; L < 3; L++) { const N = 220, pos = [], idx = [], rr = [900, 1250, 1700][L], o = R() * 50, h = [150, 235, 340][L]; const f = x => { let v = 0, a = 1, q = x * (3 + L); for (let i = 0; i < 5; i++) { v += a * (1 - Math.abs(Math.sin(q + o * (i + 1)))); q *= 2.07; a *= .5; } return v / 1.94; }; for (let i = 0; i <= N; i++) { const t = i / N * TAU, y = Math.pow(f(t / TAU * 9 + (i === N ? -9 : 0) * 1), 1.7) * h; pos.push(Math.cos(t) * rr, -60, Math.sin(t) * rr, Math.cos(t) * rr, i === N ? pos[1 * 3 + 1] : y - 20, Math.sin(t) * rr); if (i < N) { const b = i * 2; idx.push(b, b + 2, b + 1, b + 1, b + 2, b + 3); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); const mm = new THREE.MeshBasicMaterial({ color: new THREE.Color(.10, .12, .17), side: THREE.DoubleSide }); const me = new THREE.Mesh(g, mm); me.frustumCulled = false; this.scene.add(me); }
  }
  arch() {
    const T = this.tex, U = this.u, m = this.archM = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide }); m.onBeforeCompile = s => {
      Object.assign(s.uniforms, U, { tRc: { value: T.rc } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; varying vec2 vU; varying float vAo, vM; varying vec3 vO;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvU = uv; vAo = aux.x; vM = aux.y * 8.5; vO = position;').replace('#include <uv_pars_vertex>', '#include <uv_pars_vertex>');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D tRc, tNoise; uniform float uTime, uStorm; varying vec2 vU; varying float vAo, vM; varying vec3 vO; float gR, gMt, gH; vec3 gE; float ln2(float d, float w) { float a = fwidth(d) + 1e-5; return 1. - smoothstep(w - a, w + a, abs(d)); }`)
        .replace('#include <map_fragment>', `vec3 c; gR = .8; gMt = 0.; gH = 0.; gE = vec3(0.); vec3 nz = texture2D(tNoise, vU * .11).rgb;
          if (vM < .5) { c = texture2D(tRc, vU * .16).rgb * 1.35 + .03; vec2 b = abs(fract(vU / vec2(1.6, .55) + vec2(.5 * step(.5, fract(vU.y / 1.1)), 0.)) - .5); c *= 1. - .45 * smoothstep(.47, .5, max(b.x + .012, b.y)); gR = .85; }
          else if (vM < 1.5) { c = vec3(.34, .030, .022) * (.75 + .5 * texture2D(tNoise, vU * vec2(.9, .06)).r); gR = .38 + nz.g * .2; }
          else if (vM < 2.5) { vec2 g = abs(fract(vU / vec2(1.4, 1.4)) - .5); float f = smoothstep(.40, .43, max(g.x, g.y)); c = mix(vec3(.20, .022, .018), vec3(.36, .05, .03), f) * (.7 + .5 * nz.r); gH = f * .03; gR = .6; }
          else if (vM < 3.5) { float x = vU.x / .40, r = abs(fract(x) - .5) * 2.; float tube = smoothstep(.62, .50, r) , h = sqrt(max(0., 1. - pow(min(r / .56, 1.), 2.))); float y = fract(vU.y / .46); gH = h * .085 * tube + (1. - tube) * .012 * y + tube * y * .018; c = mix(vec3(.030, .085, .092), vec3(.050, .150, .152), tube) * (.65 + .7 * texture2D(tNoise, floor(vec2(x, vU.y / .46)) * .137).r) * (1. - .5 * smoothstep(.90, 1., y)); c *= mix(.45, 1., smoothstep(.0, .3, abs(r - .56))); c = mix(c, vec3(.10, .12, .05), smoothstep(.55, .85, nz.r) * .35); gR = .26 + nz.g * .25; }
          else if (vM < 4.5) { c = vec3(.80, .46, .12); gMt = .9; gR = .30 + nz.b * .15; }
          else if (vM < 5.5) { float a = vU.x * 1.4, z = fract(a), b = fract(a * .5); c = mix(vec3(.018, .085, .20), vec3(.02, .19, .13), step(.5, b)); float d = abs(z - .5); c = mix(c, vec3(.42, .035, .03), step(d, .17)); float g = max(ln2(d - .17, .02), ln2(d - .32, .012)); g = max(g, ln2(length(vec2(z - .5, (fract(vU.y * 2.2) - .5) * .6)) - .10, .015)); c = mix(c, vec3(.75, .48, .14), g); gMt = g * .7; gR = .5 - g * .2; }
          else if (vM < 6.5) { c = vec3(.012, .008, .006); }
          else { vec2 g = abs(fract(vU / vec2(.42, .42)) - .5), g2 = abs(fract((vU + .21) / vec2(.84, .84)) - .5); float f = max(smoothstep(.40, .44, max(g.x, g.y)), ln2(abs(g2.x) + abs(g2.y) - .5, .05)); c = mix(vec3(.5, .3, .15), vec3(.16, .018, .012), f); gE = vec3(1., .47, .14) * (1. - f) * (1.0 + 1.5 * uStorm) * (.8 + .3 * nz.r) * (.93 + .07 * sin(uTime * 9. + vO.x * 3.)); }
          diffuseColor.rgb = c * mix(.35, 1., vAo) * mix(vec3(1.), vec3(.9, .85, .95), 1. - vAo);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = gMt;')
        .replace('#include <normal_fragment_maps>', `if (vM > 1.5 && vM < 3.5) { vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition); float hx = dFdx(gH), hy = dFdy(gH); vec3 r1 = cross(dy, normal), r2 = cross(normal, dx); float dt = dot(dx, r1); float fade = exp(-length(vViewPosition) * .012); normal = normalize(abs(dt) * normal - sign(dt) * (hx * r1 + hy * r2) * fade); }`).replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += gE;').replace('#include <aomap_fragment>', '#include <aomap_fragment>\nreflectedLight.indirectDiffuse *= vAo; reflectedLight.indirectSpecular *= vAo * vAo;');
    };
    const G = this.d.geo, put = (g, x, y, z, ry = 0, s = 1, sh = true) => { const o = new THREE.Mesh(G[g], m); o.position.set(x, y, z); o.rotation.y = ry; o.scale.setScalar(s); o.castShadow = o.receiveShadow = sh; this.scene.add(o); return o; };
    put('temple', 0, 0, -62); put('gate', 0, 0, 37); put('pavilion', -34, this.height(-34, -30), -30, .3); put('pavilion', 36, this.height(36, -26), -26, -.35); put('altar', 0, 0, -34);
    const P = this.pillars; put('pagoda', P[0].x, P[0].y + 14, P[0].z, .5, 1.25, false); put('pagoda', P[4].x, P[4].y + 10, P[4].z, .2, 1, false); put('pavilion', P[1].x, P[1].y + 11.5, P[1].z, .8, 1.5, false); put('pavilion', P[3].x, P[3].y + 5.2, P[3].z, 1.2, 1, false);
    this.fires = []; const br = new THREE.InstancedMesh(G.brazier, m, 10), M = new THREE.Matrix4(); for (let i = 0; i < 10; i++) { const a = (i + .5) / 10 * TAU, x = Math.sin(a) * 27.6, z = Math.cos(a) * 27.6, y = this.height(x, z); br.setMatrixAt(i, M.makeTranslation(x, y, z)); this.fires.push(new THREE.Vector3(x, y + 1.9, z)); } br.castShadow = br.receiveShadow = true; this.scene.add(br);
  }
  trees() {
    const U = this.u, T = this.tex, m = new THREE.MeshLambertMaterial({ map: T.leaf, alphaTest: .42, side: THREE.DoubleSide }); const wind = 'float wf = aux.z * aux.z; transformed.x += wf * (sin(uTime * 1.3 + wp0.x * .15 + position.y) * .16 + sin(uTime * 4.1 + position.x * 3. + position.z * 2.) * .035) * (1. + uStorm * 2.5); transformed.z += wf * cos(uTime * 1.1 + wp0.z * .13) * .10 * (1. + uStorm * 2.);', inst = '\n#ifdef USE_INSTANCING\nvec4 wp0 = instanceMatrix[3];\n#else\nvec4 wp0 = vec4(0.);\n#endif\n';
    m.onBeforeCompile = s => { Object.assign(s.uniforms, U); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aux; uniform float uTime, uStorm; varying vec4 vAux; varying float vTint;').replace('#include <begin_vertex>', `#include <begin_vertex>${inst}vAux = aux; vTint = fract(wp0.x * 7.13 + wp0.z * 3.7); ${wind}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vAux; varying float vTint;').replace('#include <map_fragment>', '#include <map_fragment>\nif (vAux.y < .5) diffuseColor = vec4(.085, .058, .042, 1.); else diffuseColor.rgb *= mix(vec3(.85, .95, .9), vec3(1.25, 1.12, .8), vTint) * 1.55; diffuseColor.rgb *= vAux.x;').replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;')
        .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>\n{ vec3 L = normalize((viewMatrix * vec4(${sunG}, 0.)).xyz); float bk = pow(max(dot(normalize(vViewPosition), -L), 0.), 3.); reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1., .72, .42) * bk * vAux.y * vAux.x * 1.1 * (1. - .9 * uStormF); }`).replace('varying float vTint;', 'varying float vTint; uniform float uStorm;\n#define uStormF uStorm'); }; m.customProgramCacheKey = () => 'tree';
    const R = mulberry(9), G = this.d.geo, L = { pineA: [], pineB: [], maple: [], pineS: [] }, M = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), spots = []; this.treeSpots = spots; let n = 0;
    const ok = (x, z) => !(Math.abs(x) < 23 && z < -40) && !(Math.abs(x) < 13 && z < -20) && !(Math.abs(x) < 12 && z > 20) && Math.hypot(x + 34, z + 30) > 8.5 && Math.hypot(x - 36, z + 26) > 8.5 && spots.every(p => Math.hypot(p[0] - x, p[1] - z) > 5.2);
    while (spots.length < 40 && n++ < 3000) { const a = R() * TAU, r = 32 + R() * 50, x = Math.cos(a) * r, z = Math.sin(a) * r; if (r < this.edgeR(x, z) - 5 && ok(x, z)) spots.push([x, z]); }
    spots.forEach(([x, z], i) => { const k = i % 5 < 2 ? 'maple' : i % 2 ? 'pineA' : 'pineB'; L[k].push([x, this.height(x, z) - .1, z, .8 + R() * .55]); });
    for (const p of this.pillars) { const far = Math.hypot(p.x, p.z) > 330, c = (far ? 3 : 7) * (this.Q.level > 0 ? 1 : .6); for (let i = 0; i < c; i++) { const a = R() * TAU, r = p.r * (.15 + R() * .62); L[R() < .22 ? 'maple' : 'pineS'].push([p.x + Math.cos(a) * r, p.y + p.r * .55 * Math.sqrt(Math.max(0, 1 - Math.pow(r / p.r * .95, 2))) - 1.6, p.z + Math.sin(a) * r, 1.0 + R() * .7]); } }
    for (const [k, l] of Object.entries(L)) { const I = new THREE.InstancedMesh(G[k], m, l.length); l.forEach((p, i) => I.setMatrixAt(i, M.compose(new THREE.Vector3(p[0], p[1], p[2]), q.setFromAxisAngle(Y, R() * TAU), new THREE.Vector3(p[3], p[3], p[3])))); I.castShadow = true; I.receiveShadow = k !== 'pineS'; I.frustumCulled = false; this.scene.add(I); }
    if (this.Q.grass) { // กอหญ้า
      const g = new THREE.BufferGeometry(), P = [], N = [], V = [], X = [], I = []; for (let k = 0; k < 3; k++) { const a = k * 1.047, c = Math.cos(a), s = Math.sin(a), o = k * 4; for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { P.push(c * u * .62, v * .82 - .05, s * u * .62); N.push(0, 1, .0); V.push(u * .25 * .92 + .25, v ? .515 : .99); X.push(v ? 1 : .42, 1, v, 0); } I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(V, 2)); g.setAttribute('aux', new THREE.Float32BufferAttribute(X, 4)); g.setIndex(I); const pts = []; n = 0; while (pts.length < this.Q.grass && n++ < 60000) { const a = R() * TAU, r = 27 + R() * 58, x = Math.cos(a) * r, z = Math.sin(a) * r; if (r > this.edgeR(x, z) - 2 || (Math.abs(x) < 19 && z < -42) || (Math.abs(x) < 4.2 && r < 46) || Math.hypot(x, z + 34) < 10.2) continue; const c = Math.sin(x * .21 + 1) * Math.cos(z * .17) + Math.sin(x * .07 - z * .09); if (c + R() * 1.6 < .5) continue; pts.push([x, this.height(x, z), z]); }
      const Im = new THREE.InstancedMesh(g, m, pts.length); pts.forEach((p, i) => { const s = .55 + R() * .75; Im.setMatrixAt(i, M.compose(new THREE.Vector3(...p), q.setFromAxisAngle(Y, R() * TAU), new THREE.Vector3(s, s * (.8 + R() * .5), s))); }); Im.receiveShadow = true; Im.frustumCulled = false; this.scene.add(Im);
    }
  }
  sea() { // ทะเลเมฆ
    const g = new THREE.BufferGeometry(), P = [], I = [], nr = this.Q.level > 0 ? 84 : 56, nt = this.Q.level > 0 ? 150 : 96; for (let i = 0; i <= nr; i++) { const r = 50 + Math.pow(i / nr, 2.3) * 2300; for (let j = 0; j < nt; j++) { const a = (j + (i % 2) * .5) / nt * TAU; P.push(Math.cos(a) * r, 0, Math.sin(a) * r); if (i < nr) { const b = i * nt + j, c = i * nt + (j + 1) % nt; I.push(b, c, b + nt, c, c + nt, b + nt); } } }
    g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); const u = { ...this.u, fogColor: { value: new THREE.Color() }, fogDensity: { value: 0 } }; this.seaU = u;
    const m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: u, vertexShader: `uniform sampler2D tNoise; uniform float uTime; varying vec3 vW; varying float vH; float hh(vec2 p) { return texture2D(tNoise, p * .0021 + uTime * .0009).r * 1.1 + texture2D(tNoise, p * .0068 - uTime * .0013).b * .55 - .75; } void main() { vec3 p = position; float h = hh(p.xz); vH = h; p.y = ${CLOUD_Y.toFixed(1)} + h * 30. * smoothstep(2600., 300., length(p.xz)); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
      fragmentShader: `uniform sampler2D tNoise; uniform float uTime, uStorm, uFlash, fogDensity; uniform vec3 fogColor; varying vec3 vW; varying float vH; ${FOG_FN}
        float hf(vec2 p) { return texture2D(tNoise, p * .0021 + uTime * .0009).r * 1.1 + texture2D(tNoise, p * .0068 - uTime * .0013).b * .55 + texture2D(tNoise, p * .021 + uTime * .002).b * .17 + texture2D(tNoise, p * .055).r * .05; }
        void main() { float e = 3., h = hf(vW.xz); vec3 n = normalize(vec3((h - hf(vW.xz + vec2(e, 0.))) * 30., e, (h - hf(vW.xz + vec2(0., e))) * 30.)); vec3 S = ${sunG}, V = normalize(vW - cameraPosition); float df = clamp(dot(n, S) * .62 + .38, 0., 1.), oc = smoothstep(.55, 1.15, h);
          vec3 sun = mix(vec3(1.35, .92, .62), vec3(.10, .105, .16), uStorm), amb = mix(vec3(.40, .42, .58), vec3(.045, .05, .085), uStorm); vec3 c = amb * (.45 + .75 * oc) + sun * df * (.32 + .68 * oc) + sun * pow(max(dot(V, S), 0.), 4.) * .5 * oc; c += uFlash * vec3(.6, .7, 1.1) * (.3 + oc) * .8; gl_FragColor = vec4(applyFog(c, vW - cameraPosition, cameraPosition, fogColor, fogDensity * .8), 1.); }` });
    const o = new THREE.Mesh(g, m); o.frustumCulled = false; o.renderOrder = 5; this.scene.add(o);
  }
  pedestal() { // แท่นเมฆ + เปลวคลื่นจากโมเดลต้นฉบับ
    const g = this.ped.geo, a = new THREE.Mesh(g.clouds, new THREE.MeshStandardMaterial({ color: 0xdfeaf6, roughness: .62 })), b = new THREE.Mesh(g.curls, new THREE.MeshStandardMaterial({ roughness: .4, metalness: .05, side: THREE.DoubleSide })); this.pedCurls = b; this.altar = new THREE.Vector3(0, 1.3, -34); for (const o of [a, b]) { o.position.copy(this.altar); o.castShadow = o.receiveShadow = true; this.scene.add(o); }
  }
  setStorm(s) { this.storm = s; this.u.uStorm.value = s; const f = this.scene.fog; f.color.copy(this.fogA).lerp(this.fogB, s); f.density = lerp(.00125, .0021, s); this.sun.intensity = lerp(3.7, .85, s); this.sun.color.setRGB(1, lerp(.76, .80, s), lerp(.50, 1.05, s)); this.scene.environmentIntensity = lerp(.88, .40, s); this.hemi.intensity = lerp(.32, .26, s); }
  update(dt, t) {
    this.u.uTime.value = t; const fl = this.u.uFlash; fl.value *= Math.exp(-dt * 7); this.hemi.intensity = lerp(.32, .14, this.storm) + fl.value * 1.6; this.seaU.fogColor.value.copy(this.scene.fog.color); this.seaU.fogDensity.value = this.scene.fog.density;
    for (const p of this.pts) { const u = p.userData; u.t = Math.max(0, u.t - dt / u.d); p.intensity = u.i * u.t * u.t; }
  }
}
