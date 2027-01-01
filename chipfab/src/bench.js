// ทดสอบเครื่อง: เล่นท่ากล้องตายตัวในโรงงานตัวอย่าง วัดความลื่นจริง แล้วจับเวลาวาดแต่ละส่วนแยกกัน เพื่อรู้ว่าเครื่องนี้หนักตรงไหน
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
// มุมที่ใช้จับเวลา ต้องคงที่ทุกเวอร์ชันจึงเทียบกันได้
const TOP = { x: 5, z: 2, y: 1, d: 40, az: 0, el: .78 }, WALK = { x: 12, z: 7, yaw: .5, pitch: -.05, mx: 0, mz: 0 };
export class Bench {
  // full ภาพคมทั้งฉาก  live ภาพสดตอนขยับที่ 50%  live1 ภาพสดที่ 100%  tri เฉพาะรูปทรงของภาพสด  mir เงาสะท้อนของภาพสด  rest เฟรมตอนกล้องนิ่ง (ภาพคมที่เก็บไว้ + ของที่ขยับ)
  static COST = ['full', 'live', 'live1', 'tri', 'mir', 'rest'];
  constructor(world, sim) {
    this.w = world; this.sim = sim; this.i = 0; this.t = 0; this.live = {}; this.cost = [{}, {}]; const W = world, S = this;
    const put = v => { W.tgt = null; Object.assign(W.g, v); Object.assign(W.c, v); }, walk = () => { W.setWalk(true); Object.assign(W.walk, WALK); };
    // [ชื่อ, วินาที, เริ่ม, ทุกเฟรม]  ชื่อว่าง = อุ่นเครื่อง ไม่นับ
    this.P = [
      ['', 1.5, () => { W.setWalk(false); put(TOP); }, t => S.orbit(t)], ['top', 4, null, t => S.orbit(t + 1.5)],
      ['', .7, walk, t => { W.walk.mz = -1; }], ['walk', 5, null, t => { const s = Math.floor(t), d = [1.9, -2.4, 1.6, 2.2, -2.8]; let y = WALK.yaw; for (let i = 0; i <= Math.min(4, s); i++) y += d[i] * ease((t - i - .1) / .32); W.walk.yaw = y; W.walk.mz = s % 2 ? 0 : -1; }],
      ['', .5, () => { W.walk.mz = 0; }], ['still', 2]];
    for (const v of [0, 1]) for (const k of ['ready', ...Bench.COST]) this.P.push([null, 0, () => { if (k === 'ready') { v ? walk() : (W.setWalk(false), put(TOP)); W.front = W.job = null; W.rest = 0; } else this.cost[v][k] = this.probe(k); }]);
    this.len = this.P.reduce((s, p) => s + (p[1] || .35), 0);
  }
  orbit(t) { const g = this.w.g; g.az = Math.sin(t * .9) * .7; g.x = 5 + Math.sin(t * .7) * 16; g.d = 34 + Math.cos(t * .8) * 8; g.el = .74; }
  get done() { return this.i >= this.P.length; }
  get part() { let s = this.t; for (let i = 0; i < this.i; i++) s += this.P[i][1] || .35; return Math.min(1, s / this.len); }
  // เรียกก่อนวาดทุกเฟรม
  step(dt) { const p = this.P[this.i]; if (!p) return; if (!this.on) { this.on = 1; this.f = { n: 0, t: 0, w: 0, c: 0, s: 0 }; p[2]?.(); } else this.t += dt; p[3]?.(this.t); if (this.t >= p[1]) { if (p[0]) this.live[p[0]] = { ...this.f, step: this.w.px()[2] }; this.i++; this.t = 0; this.on = 0; } }
  // เรียกหลังวาดทุกเฟรม: ระยะห่างจากเฟรมก่อน และเวลาที่ CPU ใช้
  count(gap, cpu) { const p = this.P[this.i], f = this.f; if (!p || !p[0] || !this.on || gap > 1500 || this.t < .05) return; f.n++; f.t += gap; f.c += cpu; f.w = Math.max(f.w, gap); if (gap > 50) f.s++; }
  // เวลาวาดเฉลี่ยต่อครั้ง (มิลลิวินาที) รอจนชิปกราฟิกทำเสร็จจริงด้วยการอ่านพิกเซลกลับมา
  probe(k) {
    const W = this.w, r = W.r, gl = r.getContext(), px = new Uint8Array(4), n0 = W.n, a0 = W.auto; let run, tg = null; const end = () => { gl.finish(); if (tg) r.readRenderTargetPixels(tg, 0, 0, 1, 1, px); else gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
    if (k === 'full') { tg = W.fb[0]; run = () => { W.begin(); while (!W.task()); tg = W.fb[0]; }; }
    else if (k === 'rest') { W.auto = false; W.frame(this.sim, 0); run = () => W.still(); }
    else {
      // เตรียมเฟรมสดหนึ่งเฟรมให้ของทุกชิ้นพร้อม แล้ววาดซ้ำเฉพาะส่วนที่อยากรู้
      W.n = k === 'live1' ? 1 : 5; W.sc = k === 'live1' ? 1 : .5; W.auto = true; W.front = W.job = null; W.rest = -1; W.frame(this.sim, 0); run = () => W.live();
      if (k === 'tri' || k === 'mir') { const K = W.KL; if (k === 'mir') tg = W.rl; else { tg = this.tiny ||= W.fb[0].clone(); tg.setSize(16, 16); } const L = k === 'mir' ? [W.rf] : [W.rf, W.all]; W.comp.visible = false; run = () => { r.setRenderTarget(tg); r.clear(); for (const S of L) r.render(S, K); }; if (k === 'tri') { r.info.reset(); run(); this.tri = r.info.render.triangles; } } // ช่องเล็กจิ๋ว: เหลือแต่ค่าเรขาคณิต แทบไม่มีค่าลงสี
    }
    let t = 0, n = 1; const go = n => { const a = performance.now(); for (let i = 0; i < n; i++) run(); end(); return performance.now() - a; }; run(); end(); t = go(1); n = Math.max(1, Math.min(12, Math.round(150 / Math.max(t, 1)))); if (n > 1) t = go(n) / n;
    W.comp.visible = true; W.n = n0; W.sc = 0; W.auto = a0; W.front = W.job = null; W.rest = 0; return t;
  }
  close() { this.w.setWalk(false); this.w.front = this.w.job = null; this.tiny?.dispose(); this.tiny?.depthTexture?.dispose(); }
}
