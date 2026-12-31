import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { build, colliders, instruments, ponglangs, TOP } from './world.js';
import * as A from './audio.js';

const $ = id => document.getElementById(id);
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const store = { get best() { try { return +localStorage.best || 0; } catch { return 0; } }, set best(v) { try { localStorage.best = v; } catch {} } };

async function boot() {
  await Promise.all(['700 40px Kanit', '500 40px Kanit'].map(f => document.fonts.load(f, 'โปงลาง A')));
  let R;
  try { R = new THREE.WebGLRenderer({ canvas: $('view'), antialias: true, powerPreference: 'high-performance' }); }
  catch { $('hint').textContent = 'เครื่องนี้แสดงภาพ 3D ไม่ได้ ลองอัปเดต Android System WebView ใน Play Store แล้วเปิดใหม่'; $('enter').hidden = true; return; }
  R.toneMapping = THREE.ACESFilmicToneMapping; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#0c0c10');
  const pm = new THREE.PMREMGenerator(R); scene.environment = pm.fromScene(new RoomEnvironment(), .03).texture; pm.dispose();
  const cam = new THREE.PerspectiveCamera(62, 2, .06, 110);
  const W = build(scene);
  R.shadowMap.autoUpdate = false; R.shadowMap.needsUpdate = true;

  // ───── ขนาดจอ + ลดความละเอียดเองถ้าเครื่องช้า
  let dpr = Math.min(devicePixelRatio || 1, 2);
  const fit = () => { R.setPixelRatio(dpr); R.setSize(innerWidth, innerHeight, false); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix(); };
  addEventListener('resize', fit); fit();

  // ───── โหมดไฟ
  const MODES = [
    { n: 'ไฟขาวเต็มห้อง', hemi: 1.45, sun: 1.75, env: .55, bulb: 1, beam: .1, wash: 0, led: 1, exp: 1 },
    { n: 'ไฟโชว์', hemi: .16, sun: .06, env: .09, bulb: .12, beam: .55, wash: 230, led: .95, exp: 1.1 },
    { n: 'ไฟสปอตไลต์', hemi: .06, sun: .02, env: .035, bulb: .03, beam: .4, wash: 330, led: .28, exp: 1.1 },
  ];
  let mode = 0; const L = { ...MODES[0] };
  const HUES = [.93, .13, .58, .78, .47, .05].map(h => new THREE.Color().setHSL(h, .95, .55)), WARM = new THREE.Color('#ffe9c4'), tmpC = new THREE.Color();
  const WASH = [['#ff4fa0', '#ffd34a', '#36a0ff'], ['#fff0d6', '#fff0d6', '#fff0d6']].map(a => a.map(c => new THREE.Color(c)));
  function setMode(m) { mode = m; toast(MODES[m].n); }

  // ───── ผู้เล่น
  const P = { x: 0, y: 0, z: 7.4, yaw: 0, pitch: .02, bob: 0 }, EYE = 1.62;
  let state = 'menu', shot = -1, playing = null; // menu | walk | shot | play
  const ground = (x, z, y) => colliders.reduce((h, c) => x > c.x0 - .12 && x < c.x1 + .12 && z > c.z0 - .12 && z < c.z1 + .12 && c.top <= y + .46 ? Math.max(h, c.top) : h, 0);
  const RAD = .32;
  const free = (x, z, y) => {
    if (z > 34.4 || z < -23 || Math.abs(x) > 25.6) return false;
    if (z < -9.6 && Math.abs(x) > 14.9) return false;
    return !colliders.some(c => c.top > y + .46 && x > c.x0 - RAD && x < c.x1 + RAD && z > c.z0 - RAD && z < c.z1 + RAD);
  };
  const SHOTS = [
    { n: 'กลางฮอลล์', p: [0, 4.2, 15], t: [0, 4.6, -20], f: 62 },
    { n: 'หน้าเวที', p: [-5.6, 1.9, -3.2], t: [2.5, 3.6, -20], f: 68 },
    { n: 'บนเวทีมองผู้ชม', p: [0, 3.6, -19.4], t: [0, 2.2, 10], f: 70 },
    { n: 'มุมสูง', p: [-19, 12.6, 20], t: [2, 1.5, -13], f: 58 },
    { n: 'ถ้วยรางวัล', p: [14.4, 1.5, 6.5], t: [19.6, 1.75, 3.5], f: 58 },
  ];
  const cp = new THREE.Vector3(), cq = new THREE.Quaternion(), m4 = new THREE.Matrix4(), v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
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
  $('act').onclick = () => near && enterPlay(near);
  $('exit').onclick = leave;
  $('guide').onclick = () => lesson ? endLesson(false) : startLesson();
  $('again').onclick = () => { $('result').hidden = true; startLesson(); };
  $('done').onclick = () => { $('result').hidden = true; leave(); };

  function enterPlay(pl) { A.start(); playing = pl; go('play'); show(); A.stopMusic(); musicUI(); toast('แตะลูกโปงลางเพื่อตี'); }
  function leave() { endLesson(false); $('result').hidden = true; playing = null; go('walk'); show(); }
  window.goBack = () => { // ปุ่มย้อนกลับของ Android
    if (state === 'play') { leave(); return true; }
    if (state === 'shot') { go('walk'); show(); return true; }
    return false;
  };
  window.appPause = () => A.suspend(); window.appResume = () => A.resume();
  document.addEventListener('visibilitychange', () => document.hidden ? A.suspend() : A.resume());

  // ───── ตี + ฝึกตามลาย
  function strike(pl, i, v = 1) { const b = pl.bars[i]; b.v = v; A.bar(i, v); burst(b.m.position); }
  function onNote(kind, n) {
    if (kind === 'bar') { const b = ponglangs[n % 2 ? 1 : 0].bars[n]; b.v = 1; if (mode) burst(b.m.position); pulse = 1; }
    else instruments.filter(o => o.kind === 'drum' && o.index === n).forEach(o => { if (!n) pulse = 1.4; o.p = 1; });
  }
  let pulse = 0, lesson = null;
  const SEQ = A.TUNE.filter(n => n >= 0).slice(0, 38);
  function startLesson() { lesson = { i: 0, ok: 0, miss: 0, t0: 0 }; $('guide').textContent = 'เลิกฝึก'; $('prog').hidden = false; prog(); toast('ตีลูกที่เรืองแสง'); }
  function prog() { $('bar').style.width = lesson.i / SEQ.length * 100 + '%'; $('cnt').textContent = `${lesson.i} / ${SEQ.length}`; }
  function endLesson(win) {
    if (!lesson) return; const l = lesson; lesson = null; $('guide').textContent = 'ฝึกตามลาย'; $('prog').hidden = true;
    if (!win) return;
    const acc = Math.round(100 * l.ok / (l.ok + l.miss)), sec = (performance.now() - l.t0) / 1000, score = Math.round(acc * 8 + clamp(26 - sec, 0, 16) / 16 * 200), best = store.best;
    if (score > best) store.best = score;
    $('rTitle').textContent = score >= 850 ? 'รางวัลชนะเลิศ' : score >= 650 ? 'รองชนะเลิศ' : 'รางวัลชมเชย';
    $('rScore').textContent = score; $('rInfo').textContent = `ตีแม่น ${acc}% ใช้เวลา ${sec.toFixed(1)} วินาที ${score > best ? 'สถิติใหม่' : 'สถิติเดิม ' + best}`;
    $('result').hidden = false; A.cheer(); confetti(); setMode(1);
  }
  function playBar(i) {
    strike(playing, i);
    if (!lesson) return; if (!lesson.t0) lesson.t0 = performance.now();
    if (i === SEQ[lesson.i]) { lesson.ok++; lesson.i++; if (lesson.i >= SEQ.length) return endLesson(true); } else lesson.miss++;
    prog();
  }

  // ───── อนุภาค: ประกายเวลาตี + กระดาษสี
  const NP = 420, pg = new THREE.BufferGeometry(), pp = new Float32Array(NP * 3).fill(-50), pc = new Float32Array(NP * 3), pv = Array.from({ length: NP }, () => ({ l: 0 })); let pi = 0;
  pg.setAttribute('position', new THREE.BufferAttribute(pp, 3)); pg.setAttribute('color', new THREE.BufferAttribute(pc, 3));
  const pts = new THREE.Points(pg, new THREE.PointsMaterial({ map: W.glowT, size: .11, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })); pts.frustumCulled = false; scene.add(pts);
  function part(x, y, z, vx, vy, vz, l, c, g) { const k = pi = (pi + 1) % NP; pp.set([x, y, z], k * 3); pc.set([c.r, c.g, c.b], k * 3); Object.assign(pv[k], { vx, vy, vz, l, g }); }
  const r2 = s => (Math.random() - .5) * s;
  function burst(p) { for (let i = 0; i < 6; i++) part(p.x + r2(.1), p.y + .06, p.z + r2(.3), r2(.9), .5 + Math.random(), r2(.9), .5, WARM, 2.5); }
  const CN = 260, conf = new THREE.InstancedMesh(new THREE.PlaneGeometry(.09, .055), new THREE.MeshBasicMaterial({ side: 2, toneMapped: false }), CN), cs = []; conf.frustumCulled = false; conf.visible = false; scene.add(conf);
  const dummy = new THREE.Object3D(); let confT = 0;
  function confetti() { const c = ['#ffd42e', '#ffffff', '#2b8be8', '#ff5c8a', '#46c46a']; for (let i = 0; i < CN; i++) { cs[i] = { x: playing.x + r2(9), y: 5 + Math.random() * 5, z: playing.z + r2(8), s: .8 + Math.random(), a: Math.random() * 7 }; conf.setColorAt(i, tmpC.set(c[i % 5])); } conf.instanceColor.needsUpdate = true; conf.visible = true; confT = 9; }

  // ───── สัมผัส
  const ray = new THREE.Raycaster(), nd = new THREE.Vector2(), touches = new Map(), mv = { x: 0, y: 0 }; const view = $('view');
  const aim = e => { nd.set(e.clientX / innerWidth * 2 - 1, 1 - e.clientY / innerHeight * 2); ray.setFromCamera(nd, cam); };
  view.addEventListener('pointerdown', e => {
    A.start(); try { view.setPointerCapture(e.pointerId); } catch {}
    if (state === 'play') { hitBar(e, touches, -1); return; }
    if (state !== 'walk' && state !== 'shot') return;
    const left = e.clientX < innerWidth * .42 && e.pointerType !== 'mouse' && ![...touches.values()].some(t => t.k === 'move');
    touches.set(e.pointerId, { k: left ? 'move' : 'look', x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now() });
    if (left) { const s = $('stick'); s.style.left = e.clientX + 'px'; s.style.top = e.clientY + 'px'; s.classList.add('on'); }
  });
  function hitBar(e, map, prev) {
    aim(e); let i = -1; const h = ray.intersectObjects(playing.bars.map(b => b.m), false)[0]; if (h) i = h.object.userData.bar;
    else { // เผื่อนิ้วแตะระหว่างลูก: เลือกลูกที่ใกล้ที่สุดบนจอ
      let bd = 26; playing.bars.forEach((b, k) => { const w = .5 - k * .022, a = v1.copy(b.m.position).setZ(playing.z - w).project(cam), ax = (a.x + 1) * innerWidth / 2, ay = (1 - a.y) * innerHeight / 2, c = v2.copy(b.m.position).setZ(playing.z + w).project(cam), cx = (c.x + 1) * innerWidth / 2, cy = (1 - c.y) * innerHeight / 2; const t = clamp(((e.clientX - ax) * (cx - ax) + (e.clientY - ay) * (cy - ay)) / ((cx - ax) ** 2 + (cy - ay) ** 2), 0, 1), d = Math.hypot(e.clientX - lerp(ax, cx, t), e.clientY - lerp(ay, cy, t)); if (d < bd) { bd = d; i = k; } });
    }
    if (i >= 0 && i !== prev) playBar(i); touches.set(e.pointerId, { k: 'play', bar: i });
  }
  view.addEventListener('pointermove', e => {
    const t = touches.get(e.pointerId); if (!t) return;
    if (t.k === 'play') { if (!lesson && state === 'play') hitBar(e, touches, t.bar); return; } // รูดลูกได้ตอนเล่นอิสระ
    if (t.k === 'move') { const dx = e.clientX - t.sx, dy = e.clientY - t.sy, d = Math.hypot(dx, dy), k = d > 52 ? 52 / d : 1; mv.x = dx * k / 52; mv.y = dy * k / 52; $('knob').style.transform = `translate(${dx * k}px,${dy * k}px)`; if (d > 12 && state === 'shot') { go('walk'); show(); } }
    else { if (state === 'walk') { P.yaw -= (e.clientX - t.x) * .0052; P.pitch = clamp(P.pitch - (e.clientY - t.y) * .0042, -1.25, 1.25); } t.x = e.clientX; t.y = e.clientY; }
  });
  const end = e => {
    const t = touches.get(e.pointerId); touches.delete(e.pointerId); if (!t) return;
    if (t.k === 'move') { mv.x = mv.y = 0; $('stick').classList.remove('on'); $('knob').style.transform = ''; }
    if (t.k !== 'play' && e.type === 'pointerup' && performance.now() - t.t < 350 && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) < 12) tap(e);
  };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  let hc = 0;
  function tap(e) {
    aim(e); const h = ray.intersectObjects(instruments.map(o => o.hit), false)[0]; if (!h || h.distance > 14) return;
    const o = h.object.userData.inst; burst(h.point); hc++;
    if (o.kind === 'ponglang') { const b = ray.intersectObjects(ponglangs[o.index].bars.map(b => b.m), false)[0]; strike(ponglangs[o.index], b ? b.object.userData.bar : [5, 6, 8, 10][hc % 4]); }
    if (o.kind === 'drum') A.drum(o.index); if (o.kind === 'chap') A.chap(1.4, 0, true); if (o.kind === 'phin') [0, 1, 2].forEach(k => A.phin([5, 6, 7, 8, 9][(hc + k) % 5] - o.index, 1, A.now() + k * .11));
    if (o.kind === 'khaen') A.khaen([[0, 3, 5, 8], [1, 4, 6, 9]][o.index], 1.1, 1.3); if (o.kind === 'wot') [8, 9, 10].forEach((n, k) => A.wot(n - hc % 3, 1, A.now() + k * .13)); if (o.kind === 'hai') A.hai([0, 1, 3, 5][o.index], 1.1);
  }
  const keys = {}; addEventListener('keydown', e => { keys[e.code] = 1; if (e.code === 'Escape') window.goBack(); }); addEventListener('keyup', e => { keys[e.code] = 0; });

  // ───── ลูปหลัก
  let last = performance.now(), T = 0, near = null, slow = 0, frames = 0, acc = 0;
  function frame(nowT) {
    requestAnimationFrame(frame);
    const raw = (nowT - last) / 1000; last = nowT; const dt = Math.min(raw, .05); if (dt <= 0) return; T += dt;
    if (raw < .3) { acc += raw; if (++frames === 50) { if (acc / 50 > .027 && dpr > .85 && T > 3) { if (++slow > 1) { dpr = Math.max(.85, dpr * .84); fit(); slow = 0; } } else slow = 0; frames = 0; acc = 0; } }
    // เดิน
    if (state === 'walk') {
      let x = mv.x + (keys.KeyD || 0) - (keys.KeyA || 0), z = mv.y + (keys.KeyS || 0) - (keys.KeyW || 0); const d = Math.hypot(x, z);
      if (d > .08) {
        if (d > 1) { x /= d; z /= d; } const sp = 4.3 * dt, s = Math.sin(P.yaw), c = Math.cos(P.yaw), dx = (x * c + z * s) * sp, dz = (z * c - x * s) * sp;
        if (free(P.x + dx, P.z, P.y)) P.x += dx; if (free(P.x, P.z + dz, P.y)) P.z += dz; P.bob += dt * 9 * Math.min(1, d);
      }
      const g = ground(P.x, P.z, P.y); P.y += (g - P.y) * Math.min(1, dt * 11);
      cp.set(P.x, P.y + EYE + Math.sin(P.bob) * .022, P.z); cq.setFromEuler(new THREE.Euler(P.pitch, P.yaw, 0, 'YXZ'));
      near = P.y > TOP - .2 ? ponglangs.filter(p => Math.hypot(p.x - P.x, p.z - P.z) < 2.1).sort((a, b) => Math.abs(a.x - P.x) - Math.abs(b.x - P.x))[0] || null : null;
    } else near = null;
    $('act').hidden = !near;
    let fov = 62;
    if (state === 'menu') { const a = Math.sin(T * .12) * .42; look([Math.sin(a) * 19, 4.6, -12 + Math.cos(a) * 21], [0, 4.1, -14]); }
    if (state === 'shot') { const s = SHOTS[shot], w = Math.sin(T * .22); look([s.p[0] + w * .6, s.p[1], s.p[2]], s.t); fov = s.f; }
    if (state === 'play') { look([playing.x - .02, TOP + 2.35, playing.z - 1.12], [playing.x - .02, TOP + 1.12, playing.z + .04], new THREE.Vector3(-.2, 1, 0)); fov = clamp(88 / cam.aspect, 41, 64); }
    snap = Math.min(1, snap + dt * 1.1); const k = snap >= 1 ? 1 : 1 - Math.exp(-dt * (3 + snap * snap * 16));
    cam.position.lerp(cp, k); cam.quaternion.slerp(cq, k); if (Math.abs(cam.fov - fov) > .05) { cam.fov = lerp(cam.fov, fov, k); cam.updateProjectionMatrix(); }

    // ลูกโปงลางเด้ง
    pulse *= Math.exp(-dt * 6);
    ponglangs.forEach(pl => pl.bars.forEach((b, i) => {
      b.v *= Math.exp(-dt * 7); const h = lesson && pl === playing && SEQ[lesson.i] === i ? .55 + .35 * Math.sin(T * 9) : 0; b.hint = lerp(b.hint, h, Math.min(1, dt * 16));
      b.m.position.y = b.y - Math.sin(b.v * 9) * .018 * b.v; b.m.material.emissive.setRGB(b.v * .55 + b.hint * .95, b.v * .3 + b.hint * .68, b.hint * .08);
    }));
    // ไฟ
    const M = MODES[mode], q = 1 - Math.exp(-dt * 3.5); for (const n in L) if (n !== 'n') L[n] = lerp(L[n], M[n], q);
    W.hemi.intensity = L.hemi; W.sun.intensity = L.sun; scene.environmentIntensity = L.env; R.toneMappingExposure = L.exp;
    W.bulbGlow.opacity = L.bulb * .8; W.bulb.color.setRGB(1, .93, .78).multiplyScalar(.25 + L.bulb * .9); W.headGlow.opacity = .3 + L.beam; W.bright.forEach(m => m.color.setScalar(L.led));
    W.washes.forEach((s, i) => { s.intensity = L.wash * (mode === 1 ? .75 + pulse * .5 + .2 * Math.sin(T * 1.3 + i * 2) : i === 1 ? 1 : .12); s.color.lerp(WASH[mode === 2 ? 1 : 0][i], q); });
    const beat = Math.floor(T / 2.4);
    W.beams.forEach(({ b, m, i, back }) => {
      const sh = mode === 1, w = sh ? 1 : 0, ph = i * .8;
      const rz = mode === 2 ? b.position.x * -.055 : Math.sin(T * .7 * w + ph) * (sh ? .55 : .12), rx = mode === 2 ? .1 : sh ? (back ? -.55 : -.2) + Math.sin(T * .9 + ph * 1.7) * .35 : back ? -.25 : .1;
      b.rotation.x = lerp(b.rotation.x, rx, q); b.rotation.z = lerp(b.rotation.z, rz, q);
      m.uniforms.c.value.lerp(sh ? HUES[(i + beat) % 6] : WARM, q); m.uniforms.a.value = L.beam * (sh ? .75 + pulse * .6 : mode === 2 ? (i > 1 && i < 6 ? 1 : .15) : 1);
    });
    // อนุภาค
    for (let i = 0; i < NP; i++) { const p = pv[i]; if (p.l <= 0) continue; p.l -= dt; if (p.l <= 0) { pp[i * 3 + 1] = -50; continue; } pp[i * 3] += p.vx * dt; pp[i * 3 + 1] += p.vy * dt; pp[i * 3 + 2] += p.vz * dt; p.vy -= p.g * dt; } pg.attributes.position.needsUpdate = true;
    if (confT > 0) { confT -= dt; for (let i = 0; i < CN; i++) { const c = cs[i]; if (c.y > TOP + .02) { c.y = Math.max(TOP + .02, c.y - c.s * dt); c.a += dt * 4; } dummy.position.set(c.x + Math.sin(c.a) * .15, c.y, c.z); dummy.rotation.set(c.y > TOP + .03 ? c.a : -Math.PI / 2, c.a * .7, 0); dummy.updateMatrix(); conf.setMatrixAt(i, dummy.matrix); } conf.instanceMatrix.needsUpdate = true; if (confT <= 0) conf.visible = false; }
    R.render(scene, cam);
  }
  show(); snap = 1; $('load').remove(); $('enter').disabled = false;
  requestAnimationFrame(t => { last = t - 16; frame(t); });
  window.__dbg = { settle() { Object.assign(L, MODES[mode]); snap = 1; }, P, R, cam, ponglangs, SEQ, setMode, free, ground, get state() { return state; }, get near() { return near; }, get lesson() { return lesson; } };
}
boot().catch(e => { $('hint').textContent = 'เปิดเกมไม่สำเร็จ: ' + e.message; console.error(e); });
