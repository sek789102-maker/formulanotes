import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { build, colliders, TOP, HALL, STAGE, U } from './world.js';
import { loadModels } from './models.js';
import { buildBand } from './band.js';
import * as A from './audio.js';

const $ = id => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

async function boot() {
  await Promise.all(['700 40px Kanit', '500 40px Kanit'].map(f => document.fonts.load(f, 'โปงลาง A')));
  let R;
  try { R = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
  catch { $('hint').textContent = 'เครื่องนี้แสดงภาพ 3D ไม่ได้ ลองอัปเดต Android System WebView ใน Play Store แล้วเปิดใหม่'; $('enter').hidden = true; return; }
  R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0c0c10'); scene.fog = new THREE.Fog('#e9e4dc', 40, 260);
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture; pm.dispose();
  const cam = new THREE.PerspectiveCamera(62, 2, .08, 170);
  const W = build(scene), B = buildBand(scene, await loadModels());
  R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = true;

  // ───── ขนาดจอ + ลดความละเอียดเองถ้าเครื่องช้า
  let dpr = Math.min(devicePixelRatio || 1, 2);
  const fit = () => { R.setPixelRatio(dpr); R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener('resize', fit); fit();

  // ───── โหมดไฟ
  const MODES = [
    { n: 'ไฟขาวเต็มห้อง', hemi: 1.4, sun: 1.7, env: .55, bulb: 1, beam: .13, wash: 0, led: 1, exp: 1, up: .16, halo: .1, fog: .82 },
    { n: 'ไฟโชว์', hemi: .13, sun: .05, env: .09, bulb: .16, beam: .6, wash: 420, led: 1, exp: 1.1, up: .55, halo: .2, fog: .03 },
    { n: 'ไฟทองอบอุ่น', hemi: .12, sun: .08, env: .09, bulb: .55, beam: .42, wash: 480, led: .62, exp: 1.1, up: .5, halo: .16, fog: .03 },
  ];
  let mode = 0; const L = { ...MODES[0] };
  const HUES = [.93, .13, .58, .78, .5, .04].map(h => new THREE.Color().setHSL(h, .95, .55)), WARM = new THREE.Color('#ffe9c4'), GOLD = new THREE.Color('#ffc56a'), BLUE = new THREE.Color('#58b6ff'), tmpC = new THREE.Color();
  const WASH = [['#ff4fa0', '#ffd34a', '#36a0ff'], ['#ffc36b', '#fff0d6', '#ffc36b']].map(a => a.map(c => new THREE.Color(c))), FOG = new THREE.Color('#e9e4dc');
  function setMode(m) { mode = m; toast(MODES[m].n); }

  // ───── ผู้เล่น
  const P = { x: 0, y: 0, z: 13, yaw: 0, pitch: .1, bob: 0 }, EYE = 1.62;
  let state = 'menu', shot = -1, near = null, playing = null; // menu | walk | shot | play
  const ground = (x, z, y) => colliders.reduce((h, c) => x > c.x0 - .12 && x < c.x1 + .12 && z > c.z0 - .12 && z < c.z1 + .12 && c.top <= y + .46 ? Math.max(h, c.top) : h, 0);
  const RAD = .32;
  const free = (x, z, y) => {
    if (z > HALL.back - .8 || z < HALL.rear + 1 || Math.abs(x) > HALL.hw - .8) return false;
    if (z < HALL.front + .4 && Math.abs(x) > HALL.ow - .8) return false;
    return !colliders.some(c => c.top > y + .46 && x > c.x0 - RAD && x < c.x1 + RAD && z > c.z0 - RAD && z < c.z1 + RAD);
  };
  const SHOTS = [
    { n: 'กลางฮอลล์', p: [0, 6.5, 21], t: [0, 7.4, -34], f: 62 },
    { n: 'หน้าเวที', p: [-10, 2.3, -4], t: [4, 7.2, -34], f: 70 },
    { n: 'วงดนตรี', p: [-1.2, 3.5, -9.6], t: [-.6, 3.3, -22], f: 56 },
    { n: 'กลางเวที', p: [12, 5.4, -16.6], t: [-4, 4.4, -31], f: 72 },
    { n: 'บนเวทีมองผู้ชม', p: [0, 4.6, -30], t: [0, 6.4, 20], f: 72 },
    { n: 'มุมสูงทั้งฮอลล์', p: [-33, 19, 40], t: [2, 3, -18], f: 62 },
    { n: 'ถ้วยรางวัล', p: [24.6, 2.3, 7], t: [31.4, 2.6, 2.9], f: 66 },
  ];
  const dir = new THREE.Vector3(), cp = new THREE.Vector3(), cq = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const look = (p, t, u) => { v1.set(...p); v2.set(...t); m4.lookAt(v1, v2, u || up); cp.copy(v1); cq.setFromRotationMatrix(m4); };
  let snap = 1;
  const go = (s) => { state = s; snap = 0; };

  // ───── UI
  let tt; function toast(s) { const e = $('toast'); e.textContent = s; e.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => e.classList.remove('on'), 1700); }
  const show = () => { document.body.dataset.state = state; };
  $('enter').onclick = () => { A.start(); go('walk'); show(); toast('ลากฝั่งซ้ายเพื่อเดิน ฝั่งขวาเพื่อหันมอง'); };
  $('bLight').onclick = () => setMode((mode + 1) % 3);
  const musicUI = () => { $('bMusic').classList.toggle('active', A.playing()); };
  $('bMusic').onclick = () => { if (A.playing()) { A.stopMusic(); toast('หยุดเพลง'); } else { A.playMusic(onNote); toast('เปิดเพลงโปงลาง'); } musicUI(); };
  $('bCam').onclick = () => { shot = (shot + 1) % SHOTS.length; go('shot'); show(); toast(SHOTS[shot].n); };
  $('bWalk').onclick = () => { go('walk'); show(); };
  $('bFx').onclick = () => { A.start(); effects(); };
  $('act').onclick = () => { if (!near) return; A.start(); A.stopMusic(); musicUI(); playing = near; go('play'); show(); toast('แตะลูกเพื่อตี ลากนิ้วเพื่อรูด'); };
  const leave = () => { playing = null; touches.clear(); go('walk'); show(); };
  $('exit').onclick = leave;
  window.goBack = () => { // ปุ่มย้อนกลับของ Android
    if (state === 'play') { leave(); return true; }
    if (state === 'shot') { go('walk'); show(); return true; }
    return false;
  };
  window.appPause = () => A.suspend(); window.appResume = () => A.resume();
  document.addEventListener('visibilitychange', () => document.hidden ? A.suspend() : A.resume());

  let pulse = 0; const onNote = (kind, n) => { B.note(kind, n); if (kind === 'drum' && !n) pulse = 1.4; };

  // ───── อนุภาค: พลุน้ำพุ + กระดาษสี + ควัน
  const NP = 1500, pg = new THREE.BufferGeometry(), pp = new Float32Array(NP * 3).fill(-50), pc = new Float32Array(NP * 3), pv = Array.from({ length: NP }, () => ({ l: 0 })); let pi = 0;
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: W.glowT, size: .62, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); pts.frustumCulled = false; scene.add(pts);
  function part(x, y, z, vx, vy, vz, l, c, g) { const k = pi = (pi + 1) % NP; pp.set([x, y, z], k * 3); pc.set([c.r, c.g, c.b], k * 3); Object.assign(pv[k], { vx, vy, vz, l, g }); }
  const r2 = s => (Math.random() - .5) * s;
  const CN = 700, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.17, .1), new THREE.MeshBasicMaterial({ side: 2, toneMapped: false }), CN), cs = []; conf.frustumCulled = false; conf.visible = false; scene.add(conf);
  const dummy = new THREE.Object3D(); let confT = 0;
  let fxT = 0; const JET = [-14, -8.5, -3, 3, 8.5, 14];
  function effects() {
    fxT = 5.5; A.whoosh(); toast('ยิงเอฟเฟกต์'); if (mode === 0) setMode(1);
    const c = ['#ffd42e', '#ffffff', '#2b8be8', '#ff5c8a', '#46c46a'];
    for (let i = 0; i < CN; i++) { cs[i] = { x: r2(42), y: 9 + Math.random() * 14, z: -24 + r2(18) + Math.random() * 14, s: 1.3 + Math.random() * 1.2, a: Math.random() * 7 }; conf.setColorAt(i, tmpC.set(c[i % 5])); }
    conf.instanceColor.needsUpdate = true; conf.visible = true; confT = 16;
  }
  const SM = 46, smoke = []; const smokeM = new THREE.SpriteMaterial({ map: W.glowT, color: '#b9d4ff', transparent: true, opacity: 0, depthWrite: false });
  for (let i = 0; i < SM; i++) { const s = new THREE.Sprite(smokeM); s.userData = { x: r2(44), z: -24 + r2(17), k: Math.random() * 7 }; s.scale.set(9, 2.6, 1); s.visible = false; scene.add(s); smoke.push(s); }

  // ───── สัมผัส
  const touches = new Map(), mv = { x: 0, y: 0 }, view = $('view');
  view.addEventListener('pointerdown', e => {
    A.start(); try { view.setPointerCapture(e.pointerId); } catch {}
    if (state === 'play') { touches.set(e.pointerId, { k: 'play', bar: hitBar(e, -1) }); return; }
    if (state !== 'walk' && state !== 'shot') return;
    const left = e.clientX < innerWidth * .42 && e.pointerType !== 'mouse' && ![...touches.values()].some(t => t.k === 'move');
    touches.set(e.pointerId, { k: left ? 'move' : 'look', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (left) { const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.classList.add('on'); }
  });
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(); ray.far = 22;
  const aim = e => { nd.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(nd, cam); };
  const spark = p => { for (let i = 0; i < 7; i++) part(p.x + r2(.06), p.y, p.z + r2(.06), r2(1.3), .5 + Math.random() * 1.1, r2(1.3), .45, WARM, 3); };
  function hitBar(e, prev) { // ลูกเรียงซ้ายไปขวาบนจอ เลือกลูกที่ใกล้นิ้วที่สุด ไม่ต้องแตะแม่น
    let best = -1, d = 1e9, gap = 0; const xs = playing.bars.map(b => (playing.g.localToWorld(v1.copy(b.p)).project(cam).x + 1) * innerWidth / 2);
    xs.forEach((x, i) => { const q = Math.abs(x - e.clientX); if (q < d) { d = q; best = i; } }); gap = Math.abs(xs[1] - xs[0]);
    if (d > gap || snap < .75) return prev; if (best !== prev) { B.strike(playing, best); spark(playing.g.localToWorld(playing.bars[best].p.clone()).addScaledVector(playing.view.n, .06)); } return best;
  }
  function tap(e) { aim(e); const h = ray.intersectObjects(B.items.map(o => o.g), true)[0]; if (h) { B.play(h.object.userData.item, h); spark(h.point); } }
  view.addEventListener('pointermove', e => {
    const t = touches.get(e.pointerId); if (!t) return;
    if (t.k === 'play') { if (state === 'play') t.bar = hitBar(e, t.bar); return; }
    if (t.k === 'move') { const dx = e.clientX - t.sx, dy = e.clientY - t.sy, d = Math.hypot(dx, dy), k = d > 52 ? 52 / d : 1; mv.x = dx * k / 52; mv.y = dy * k / 52; $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`; if (d > 12 && state === 'shot') { go('walk'); show(); } }
    else { if (state === 'walk') { P.yaw -= (e.clientX - t.x) * .0052; P.pitch = clamp(P.pitch - (e.clientY - t.y) * .0042, -1.25, 1.25); } t.x = e.clientX; t.y = e.clientY; }
  });
  const end = e => {
    const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t) return;
    if (t.k === 'move') { mv.x = mv.y = 0; $('stick').classList.remove('on'); $('knob').style.transform = ''; }
  };
  view.addEventListener('pointerup', e => { const t = touches.get(e.pointerId); if (t && t.k !== 'play' && performance.now() - t.t < 400 && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) < 12) tap(e); });
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  const keys = {}; addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'Escape') window.goBack(); }); addEventListener('keyup', e => { keys[e.code] = 0; });

  // ───── ลูปหลัก
  let last = performance.now(), T = 0, slow = 0, frames = 0, acc = 0;
  function frame(nowT) {
    requestAnimationFrame(frame);
    const raw = (nowT - last) / 1000; last = nowT; const dt = Math.min(raw, .05); if (dt <= 0) return; T += dt;
    if (raw < .3) { acc += raw; if (++frames === 50) { if (acc / 50 > .027 && dpr > .85 && T > 3) { if (++slow > 1) { dpr = Math.max(.85, dpr * .84); fit(); slow = 0; } } else slow = 0; frames = 0; acc = 0; } }
    // เดิน
    if (state === 'walk') {
      let x = mv.x + (keys.KeyD || 0) - (keys.KeyA || 0), z = mv.y + (keys.KeyS || 0) - (keys.KeyW || 0); const d = Math.hypot(x, z);
      if (d > .08) {
        if (d > 1) { x /= d; z /= d; } const sp = (4 + 3.5 * Math.max(0, Math.min(1, d) - .7) / .3) * dt, s = Math.sin(P.yaw), c = Math.cos(P.yaw), dx = (x * c + z * s) * sp, dz = (z * c - x * s) * sp;
        if (free(P.x + dx, P.z, P.y)) P.x += dx; if (free(P.x, P.z + dz, P.y)) P.z += dz; P.bob += dt * 9 * Math.min(1, d);
      }
      const g = ground(P.x, P.z, P.y); P.y += (g - P.y) * Math.min(1, dt * 11);
      cp.set(P.x, P.y + EYE + Math.sin(P.bob) * .022, P.z); cq.setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
    }
    near = state === 'walk' && P.y > TOP - .2 ? B.keyed.map(o => [Math.hypot(o.x - P.x, o.z - P.z), o]).filter(([d, o]) => d < 3.1 && ((o.x - P.x) * -Math.sin(P.yaw) + (o.z - P.z) * -Math.cos(P.yaw)) / d > .35).sort((a, b) => a[0] - b[0])[0]?.[1] || null : null; $('act').hidden = !near; if (near) $('act').textContent = near.kind === 'steel' ? 'ตีโปงลางเหล็ก' : 'ตีโปงลาง';
    let fov = 56;
    if (state === 'menu') { const a = Math.sin(T * .12) * .42; look([Math.sin(a) * 30, 5.6, -20 + Math.cos(a) * 36], [0, 6.6, -25]); }
    if (state === 'shot') { const s = SHOTS[shot], w = Math.sin(T * .22); look([s.p[0] + w * .6, s.p[1], s.p[2]], s.t); fov = s.f; }
    if (state === 'play') { const w = playing.view, D = 2.4; v2.copy(w.c).addScaledVector(w.n, D); fov = 2 * Math.atan(w.w * .59 / D / cam.aspect) * 180 / Math.PI; look(v2.toArray(), w.c.toArray(), new THREE.Vector3().crossVectors(w.right, w.n.clone().negate())); }
    snap = Math.min(1, snap + dt * 1.1); const k = snap >= 1 ? 1 : 1 - Math.exp(-dt * (3 + snap * snap * 16));
    cam.position.lerp(cp, k); cam.quaternion.slerp(cq, k); if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, k); cam.updateProjectionMatrix(); }

    pulse *= Math.exp(-dt * 6); U.t.value = T; B.update(dt);
    // ไฟ
    const M = MODES[mode], q = 1 - Math.exp(-dt * 3.5); for (const n in L) if (n !== 'n') L[n] = lerp(L[n], M[n], q);
    W.hemi.intensity = L.hemi; W.sun.intensity = L.sun; scene.environmentIntensity = L.env; R.toneMappingExposure = L.exp;
    W.bulbGlow.opacity = L.bulb * .7; W.starGlow.opacity = L.bulb * .6; W.bulb.color.setRGB(1, .93, .78).multiplyScalar(.25 + L.bulb * .9); W.headGlow.opacity = .25 + L.beam; W.bright.forEach(m => m.color.setScalar(L.led)); W.roofBack.color.setScalar(L.led * .72);
    U.led.value = L.led; W.halo.material.opacity = L.halo * (1 + pulse * .25); scene.fog.color.copy(FOG).multiplyScalar(L.fog);
    const beat = Math.floor(T / 2.4), show = mode === 1, gold = mode === 2;
    U.upA.value = L.up * (show ? 1 + pulse * .4 : 1); U.up.value.lerp(show ? HUES[[2, 3, 0, 2, 4][beat % 5]] : GOLD, q * .6); U.strip.value.lerp(show ? HUES[(beat + 2) % 6] : gold ? GOLD : BLUE, q); W.stripG.color.setRGB(1, .8, .34).multiplyScalar(.85 + pulse * .3);
    W.washes.forEach((s, i) => { s.intensity = L.wash * (show ? .75 + pulse * .5 + .2 * Math.sin(T * 1.3 + i * 2) : .8); s.color.lerp(WASH[gold ? 1 : 0][i], q); });
    W.beams.forEach(({ b, m, i, kind }) => {
      const ph = i * .8, x = b.position.x, up = kind === 'up'; let rx, rz;
      if (up) { rx = Math.PI - .3 + (show ? Math.sin(T * .8 + ph) * .3 : 0); rz = -Math.sign(x) * (.35 + (show ? Math.sin(T * .6 + ph) * .3 : 0)) * -1; }
      else if (show) { rz = Math.sin(T * .7 + ph) * .55; rx = (kind === 'back' ? -.62 : .22) + Math.sin(T * .9 + ph * 1.7) * .32; }
      else if (gold) { rz = x * -.026; rx = kind === 'back' ? -.12 : .28; }
      else { rz = Math.sin(T * .1 + ph) * .1; rx = kind === 'back' ? -.12 : .16; }
      b.rotation.x = lerp(b.rotation.x, rx, q); b.rotation.z = lerp(b.rotation.z, rz, q);
      const c = m.uniforms.c.value.lerp(show ? HUES[(i + beat) % 6] : gold ? GOLD : WARM, q), a = m.uniforms.a.value = L.beam * (show ? .75 + pulse * .6 : 1) * (up && !show ? .5 : 1);
      // วงแสงตกพื้น
      dir.set(0, -1, 0).applyQuaternion(b.quaternion); let y = TOP, t = dir.y < -.1 ? (y - b.position.y) / dir.y : 0; let hx = x + dir.x * t, hz = b.position.z + dir.z * t;
      if (t && (Math.abs(hx) > STAGE.hw || hz > STAGE.z1)) { y = 0; t = -b.position.y / dir.y; hx = x + dir.x * t; hz = b.position.z + dir.z * t; }
      const ok = t > 0 && hz > -33.5; dummy.position.set(hx, y + .035 + i * .0015, hz); dummy.rotation.set(0, 0, 0); dummy.scale.setScalar(ok ? 6.5 : .0001); dummy.updateMatrix(); W.pools.setMatrixAt(i, dummy.matrix); W.pools.setColorAt(i, tmpC.copy(c).multiplyScalar(a * (mode ? .75 : .35)));
    });
    W.pools.instanceMatrix.needsUpdate = true; W.pools.instanceColor.needsUpdate = true; dummy.scale.setScalar(1);
    if (fxT > 0) { fxT -= dt; const n = Math.min(6, Math.ceil(dt * 120)); JET.forEach(x => { for (let k = 0; k < n; k++) part(x + r2(.1), TOP + .1, STAGE.z1 - .9, r2(1.7), 9 + Math.random() * 3.5, r2(1.7), .9 + Math.random() * .7, k % 2 ? WARM : GOLD, 9.8); }); }
    const so = fxT > 0 || show ? (fxT > 0 ? .3 : .1) : 0; smokeM.opacity = lerp(smokeM.opacity, so, q * .5); smoke.forEach(s => { s.visible = smokeM.opacity > .004; const u = s.userData; s.position.set(u.x + Math.sin(T * .2 + u.k) * 3, TOP + .75 + Math.sin(T * .35 + u.k * 2) * .25, u.z); });
    // อนุภาค
    for (let i = 0; i < NP; i++) { const p = pv[i]; if (p.l <= 0) continue; p.l -= dt; if (p.l <= 0) { pp[i * 3 + 1] = -50; continue; } pp[i * 3] += p.vx * dt; pp[i * 3 + 1] += p.vy * dt; pp[i * 3 + 2] += p.vz * dt; p.vy -= p.g * dt; } pg.attributes.position.needsUpdate = pg.attributes.color.needsUpdate = true;
    if (confT > 0) { confT -= dt; for (let i = 0; i < CN; i++) { const c = cs[i]; const fl = c.z < STAGE.z1 ? TOP + .02 : .02; if (c.y > fl) { c.y = Math.max(fl, c.y - c.s * dt); c.a += dt * 4; } dummy.position.set(c.x + Math.sin(c.a) * .15, c.y, c.z); dummy.rotation.set(c.y > fl + .01 ? c.a : -Math.PI / 2, c.a * .7, 0); dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix); } conf.instanceMatrix.needsUpdate = true; if (confT <= 0) conf.visible = false; }
    R.render(scene, cam);
  }
  show(); snap = 1; $('load').remove(); $('enter').disabled = false;
  requestAnimationFrame(t => { last = t - 16; frame(t); });
  window.__dbg = { B, A, settle() { Object.assign(L, MODES[mode]); snap = 1; }, P, R, cam, setMode, free, ground, effects, get fx() { return { fxT, live: pv.filter(p => p.l > 0).length, y: Math.max(...pp.filter((_, i) => i % 3 === 1)), T }; }, get state() { return state; } };
}
boot().catch(e => { $('hint').textContent = 'เปิดเกมไม่สำเร็จ: ' + e.message; console.error(e); });
