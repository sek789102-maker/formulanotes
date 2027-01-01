// ระบบจำลองโรงงาน ไม่ผูกกับกราฟิก จึงทดสอบแยกได้
import { RES, MACH, ORDER, NODES, NODE_ORDER, ROUTES, CUST, UPG, CAPS, CLEAN, QUESTS, portPos, haul, murphy } from './data.js';

import { tr } from './i18n.js';

export const VERSION = 1;
// ข้อความเหตุการณ์ สร้างตอนแสดงผล จึงเปลี่ยนตามภาษาได้ (e.text คือเซฟรุ่นเก่า)
export const evText = e => e.text || (e.res ? tr(`${RES[e.res].name}ขาดแคลน ราคาขึ้น 2.5 เท่า`, `${RES[e.res].name} shortage: price up 2.5 times`) : e.node ? tr(`${NODES[e.node].product}ขาดตลาด ราคาขึ้น 40%`, `${NODES[e.node].name} ${NODES[e.node].product} shortage: price up 40%`) : e.hit ? tr(`ไฟตก! ${MACH[e.hit].name}สุขภาพลดลง 30%`, `Power dip! ${MACH[e.hit].name} lost 30% health`) : tr(`รัฐบาลให้เงินส่งเสริมเซมิคอนดักเตอร์ ${e.gift.toFixed(1)} ล้าน`, `The government granted $${e.gift.toFixed(1)}M to support semiconductors`));
export function newGame(free = false) {
  const s = {
    v: VERSION, free, t: 0, money: free ? 99999 : 64, res: { sand: 0, carbon: 0, resist: 0, gas: 0, metal: 0, tin: 0 },
    mult: { sand: 1, carbon: 1, resist: 1, gas: 1, metal: 1, tin: 1 }, bare: 0, chips: {}, nodes: { n130: { on: true, lots: 0 } },
    machines: [], items: [], offers: [], orders: [], rep: 0, loan: 0, upg: {}, quest: 0, nid: 1, nextOffer: 20, nextEvent: 200, ev: null,
    stats: { bought: {}, lots: 0, shipped: 0, failed: 0, earned: 0 }, last: null, rr: 0,
  };
  for (const k in UPG) s.upg[k] = 0;
  if (free) for (const k of NODE_ORDER) s.nodes[k] = { on: k === 'n5', lots: 30 };
  return s;
}

export class Sim {
  constructor(s, on = () => {}) { this.s = s; this.on = on; this.income = []; this.rnd = Math.random; this.offline = false; this.lay(); }
  // เซฟจากผังโรงงานรุ่นก่อน (ก่อน 0.7): ย้ายชิ้นงานที่ค้างอยู่มาไว้ที่ผังใหม่
  lay() { const s = this.s; if (s.lay === 2) return; s.lay = 2; for (const i of s.items) { const t = MACH[i.at] ? i.at : 'saw', p = portPos(t, 0); i.at = t; i.as = 0; i.x = i.fx = p.x; i.z = i.fz = p.z; i.ft = t; } }

  // ---------- สอบถาม ----------
  count(t) { let n = 0; for (const m of this.s.machines) if (m.type === t) n++; return n; }
  cap() { return CAPS[this.s.upg.store]; }
  maxOrders() { return 3 + this.s.upg.sales; }
  price(node) { const e = this.s.ev; return NODES[node].price * (e && e.node === node ? e.mul : 1); }
  resPrice(r) { return RES[r].price * this.s.mult[r]; }
  upCost(m) { return MACH[m.type].cost * (0.35 + 0.15 * (m.lv - 1)); }
  pmCost(m) { return MACH[m.type].cost * 0.02; }
  rate(m) { return (1 + 0.3 * (m.lv - 1)) * (m.health < 35 ? 0.55 : 1) * (m.boost > 0 ? 1.5 : 1); }
  missing(node) { return [...new Set(ROUTES[node].map(r => r.s))].filter(t => !MACH[t].optional && !this.count(t)); }
  d0(node) {
    const n = NODES[node], st = this.s.nodes[node] || { lots: 0 };
    let h = 0, c = 0; for (const m of this.s.machines) if (MACH[m.type].zone === 'fab') { h += m.health; c++; }
    const wear = c ? 1 + (1 - h / c / 100) * 0.5 : 1;
    return (n.floor + (n.d0 - n.floor) * Math.exp(-st.lots / 12)) * CLEAN[this.s.upg.clean] * (this.count('metro') ? 0.72 : 1) * wear;
  }
  yield(node) { return murphy(NODES[node].area, this.d0(node)); }
  perMin() { const t = this.s.t; this.income = this.income.filter(i => t - i[0] < 90); return this.income.reduce((a, i) => a + i[1], 0) / Math.min(1.5, Math.max(.5, t / 60)); }
  wip() { return this.s.items.filter(i => i.kind === 'lot').length; }

  // ---------- คำสั่งผู้เล่น ----------
  pay(c) { if (this.s.money < c) { this.on('toast', { m: tr('เงินไม่พอ', 'Not enough money'), bad: 1 }); return false; } this.s.money -= c; return true; }
  gain(v, tag) {
    const s = this.s;
    if (s.loan > 0 && tag === 'sale') { const r = Math.min(s.loan, v * 0.2); s.loan -= r; v -= r; if (s.loan < 1e-6) s.loan = 0; }
    s.money += v; if (tag === 'sale') { s.stats.earned += v; this.income.push([s.t, v]); }
  }
  buyRes(r, packs = 1) {
    const s = this.s, amt = Math.min(RES[r].pack * packs, this.cap() - s.res[r]);
    if (amt <= 0.01) { this.on('toast', { m: tr('คลังเต็มแล้ว', 'Storage is full'), bad: 1 }); return false; }
    if (!this.pay(amt * this.resPrice(r))) return false;
    s.res[r] += amt; s.stats.bought[r] = (s.stats.bought[r] || 0) + amt; this.on('buy'); return true;
  }
  freeSlot(t) { const u = new Set(this.s.machines.filter(m => m.type === t).map(m => m.slot)); for (let i = 0; i < MACH[t].slots; i++) if (!u.has(i)) return i; }
  build(t, slot = this.freeSlot(t)) {
    if (slot === undefined || this.s.machines.some(m => m.type === t && m.slot === slot)) return null;
    if (!this.pay(MACH[t].cost)) return null;
    const m = { id: this.s.nid++, type: t, slot, lv: 1, health: 100, st: 'idle', why: '', prog: 0, dur: 1, job: 0, boost: 0, done: 0 };
    this.s.machines.push(m);
    for (const it of this.s.items) if (it.to && !it.busy && this.mach(it.to)?.type === t && it.tt >= it.td) it.to = 0;
    this.on('build', m); return m;
  }
  upgrade(m) { if (m.lv >= 5 || !this.pay(this.upCost(m))) return false; m.lv++; this.on('upgrade', m); return true; }
  service(m) { if (m.st === 'pm' || m.st === 'run' && m.pmq || m.health > 97) return false; if (!this.pay(this.pmCost(m))) return false; if (m.st === 'run') m.pmq = 1; else { m.st = 'pm'; m.prog = 0; m.dur = 7; } return true; }
  research(id) {
    const i = NODE_ORDER.indexOf(id); if (this.s.nodes[id] || !this.s.nodes[NODE_ORDER[i - 1]]) return false;
    if (!this.pay(NODES[id].rd)) return false;
    this.s.nodes[id] = { on: true, lots: 0 }; this.on('research', id); return true;
  }
  buyUpg(k) { const l = this.s.upg[k]; if (l >= UPG[k].max || !this.pay(UPG[k].cost[l])) return false; this.s.upg[k]++; this.on('upg', k); return true; }
  accept(id) {
    const s = this.s, i = s.offers.findIndex(o => o.id === id); if (i < 0) return;
    if (s.orders.length >= this.maxOrders()) return this.on('toast', { m: tr('รับงานเต็มแล้ว ส่งงานเก่าก่อน', 'Your order book is full. Ship an order first'), bad: 1 });
    const o = s.offers.splice(i, 1)[0]; o.left = o.time; s.orders.push(o); this.on('accept', o);
  }
  reject(id) { this.s.offers = this.s.offers.filter(o => o.id !== id); }
  deliver(id) {
    const s = this.s, o = s.orders.find(o => o.id === id); if (!o || (s.chips[o.node] || 0) < o.qty) return false;
    s.chips[o.node] -= o.qty; s.orders = s.orders.filter(q => q !== o); this.gain(o.pay, 'sale');
    s.rep = Math.min(100, s.rep + 2.5); s.stats.shipped++; this.on('ship', o); return true;
  }
  sellSpot(node) {
    const s = this.s, q = s.chips[node] || 0; if (q < 1) return false; s.chips[node] = 0;
    const v = q * this.price(node) * 0.72; this.gain(v, 'sale'); this.on('spot', { node, q, v }); return true;
  }
  borrow() { const s = this.s; if (s.loan > 0) return false; s.loan = 24; s.money += 20; this.on('toast', { m: tr('ได้เงินกู้ 20 ล้าน คืน 24 ล้านจากยอดขาย', 'You borrowed $20M. Repay $24M from sales') }); return true; }
  buyBare() { if (!this.pay(0.55)) return false; this.s.bare++; this.on('buy'); return true; }
  boost(m, sec) { m.boost = Math.max(m.boost, 0) + sec; }

  // ---------- จำลอง ----------
  mach(id) { return this.s.machines.find(m => m.id === id); }
  step(dt) {
    const s = this.s; s.t += dt;
    const byType = {}, q = new Map();
    for (const m of s.machines) { (byType[m.type] ||= []).push(m); q.set(m.id, []); }
    const load = new Map(s.machines.map(m => [m.id, m.st === 'run' ? 1 : m.st === 'pm' ? 2 : 0]));
    for (const it of s.items) if (it.to) {
      if (it.tt < it.td) it.tt += dt;
      if (!it.busy) { load.set(it.to, (load.get(it.to) || 0) + 1); if (it.tt >= it.td) q.get(it.to)?.push(it); }
    }
    // ส่งของไปเครื่องถัดไป
    for (const it of s.items) if (!it.to) {
      if (it.kind === 'lot' && it.i < ROUTES[it.node].length && ROUTES[it.node][it.i].s === 'metro' && !byType.metro) it.i++;
      const t = this.nextType(it), ms = byType[t]; if (!ms) { it.stuck = t; continue; }
      it.stuck = 0; let b = ms[0], bl = 1e9; for (const m of ms) { const l = (load.get(m.id) + (m.health < 5 ? 5 : 0)) / this.rate(m); if (l < bl) { bl = l; b = m; } }
      load.set(b.id, load.get(b.id) + 1);
      const d = haul(it.at, it.as || 0, b.type, b.slot);
      it.fx = it.x; it.fz = it.z; it.ft = it.at; it.to = b.id; it.tt = 0; it.td = 1.4 + d / (13 * (1 + 0.4 * s.upg.oht));
    }
    const qn = t => { let n = 0; for (const m of byType[t] || []) n += load.get(m.id); return n; };
    for (const m of s.machines) {
      if (m.boost > 0) m.boost -= dt;
      if (m.st === 'pm') { m.prog += dt; if (m.prog >= m.dur) { m.health = 100; m.st = 'idle'; } continue; }
      if (m.st === 'run') { m.prog += dt * this.rate(m); if (m.prog >= m.dur) this.finish(m); if (m.st === 'run') continue; }
      if (m.pmq) { m.pmq = 0; m.st = 'pm'; m.prog = 0; m.dur = 7; continue; }
      if (s.upg.autopm && m.health < 45 && s.money > this.pmCost(m) && this.service(m)) continue;
      this.start(m, q.get(m.id), byType, qn);
    }
    // ปล่อยเวเฟอร์เข้าสายผลิต
    if (s.bare > 0) {
      let fab = 0; for (const m of s.machines) if (MACH[m.type].zone === 'fab') fab++;
      if (this.wip() < 3 + Math.floor(fab * 0.75)) { const n = this.pick(); if (n) { s.bare--; const p = portPos('saw', 0); s.items.push({ id: s.nid++, kind: 'lot', node: n, i: 0, x: p.x, z: p.z, at: 'saw', as: 0, to: 0, tt: 0, td: 0 }); } }
    }
    if (s.upg.autobuy) for (const r in RES) if (s.res[r] < this.cap() * 0.3 && (r !== 'tin' || byType.euv || byType.hina) && s.money > RES[r].pack * this.resPrice(r) * 2) this.buyRes(r, Math.max(1, Math.floor(this.cap() * .5 / RES[r].pack)));
    if (this.offline) return;
    // ลูกค้า
    s.nextOffer -= dt;
    if (s.nextOffer <= 0) { s.nextOffer = 22 + this.rnd() * 18 - s.rep * 0.1; if (s.offers.length < 5 && s.stats.lots > 0) this.offer(); else if (!s.stats.lots) s.nextOffer = 3; }
    for (const o of s.offers) o.exp -= dt; if (s.offers.some(o => o.exp <= 0)) s.offers = s.offers.filter(o => o.exp > 0);
    for (const o of [...s.orders]) {
      o.left -= dt;
      if (s.upg.autoship && (s.chips[o.node] || 0) >= o.qty) { this.deliver(o.id); continue; }
      if (o.left <= 0) { s.orders = s.orders.filter(q => q !== o); const f = Math.min(s.money, o.pay * 0.08); s.money -= f; s.rep = Math.max(0, s.rep - 4); s.stats.failed++; this.on('late', { o, f }); }
    }
    // เหตุการณ์
    if (s.ev && (s.ev.left -= dt) <= 0) { if (s.ev.res) s.mult[s.ev.res] = 1; s.ev = null; }
    if (s.stats.lots > 2 && (s.nextEvent -= dt) <= 0) { s.nextEvent = 170 + this.rnd() * 140; if (!s.ev) this.event(); }
    const Q = QUESTS[s.quest]; if (Q && !s.free && Q.ok(s)) { s.quest++; s.money += Q.r; this.on('quest', Q); }
  }
  nextType(it) { return it.kind === 'mg' ? 'siemens' : it.kind === 'poly' ? 'cz' : it.kind === 'ingot' ? 'saw' : ROUTES[it.node][it.i].s; }
  pick() {
    const s = this.s, ok = NODE_ORDER.filter(n => s.nodes[n]?.on && !this.missing(n).length); if (!ok.length) return null;
    let best = null, bv = 0;
    for (const n of ok) {
      const good = NODES[n].dpw * 1000 * this.yield(n); let need = 0; for (const o of s.orders) if (o.node === n) need += o.qty;
      need = (need - (s.chips[n] || 0)) / good - s.items.filter(i => i.node === n).length; if (need > bv) { bv = need; best = n; }
    }
    return best || ok[s.rr++ % ok.length];
  }
  start(m, queue, byType, qn) {
    const s = this.s, M = MACH[m.type]; let it = null; m.st = 'idle'; m.why = '';
    if (m.health < 1) { m.st = 'block'; m.why = tr('เครื่องเสื่อม ต้องซ่อมบำรุง', 'Worn out, needs service'); return; }
    const lim = t => 2 * Math.max(1, byType[t]?.length || 0);
    if (m.type === 'arc') { if (qn('siemens') + s.items.filter(i => i.kind === 'mg' && !i.to).length >= lim('siemens')) { m.why = tr('รอเตาซีเมนส์ว่าง', 'Waiting for a Siemens reactor'); return; } }
    else {
      if (!queue.length) { m.why = tr('รอชิ้นงาน', 'Waiting for work'); return; }
      it = queue[0]; for (const j of queue) if (j.kind === 'lot' && j.i > it.i) it = j;
      if (m.type === 'siemens' && qn('cz') + s.items.filter(i => i.kind === 'poly' && !i.to).length >= lim('cz')) { m.why = tr('รอเครื่องดึงผลึกว่าง', 'Waiting for a crystal puller'); return; }
      if (m.type === 'cz' && qn('saw') + s.items.filter(i => i.kind === 'ingot' && !i.to).length >= lim('saw')) { m.why = tr('รอเลื่อยลวดว่าง', 'Waiting for a wire saw'); return; }
      if (m.type === 'saw' && s.bare > 24) { m.why = tr('เวเฟอร์เปล่าเต็มคลัง', 'Bare wafer storage is full'); return; }
    }
    for (const r in M.use) if (s.res[r] < M.use[r]) { m.st = 'block'; m.why = tr('ขาด', 'Out of: ') + RES[r].name; m.need = r; return; }
    for (const r in M.use) s.res[r] -= M.use[r];
    m.st = 'run'; m.prog = 0; m.dur = M.dur; m.job = it ? it.id : 0; if (it) it.busy = 1;
  }
  finish(m) {
    const s = this.s, p = portPos(m.type, m.slot); m.st = 'idle'; m.done++; m.health = Math.max(0, m.health - 0.55);
    const mk = kind => s.items.push({ id: s.nid++, kind, x: p.x, z: p.z, at: m.type, as: m.slot, to: 0, tt: 0, td: 0 });
    const idx = s.items.findIndex(i => i.id === m.job), it = s.items[idx];
    if (m.type === 'arc') return mk('mg');
    if (!it) return;
    if (it.kind !== 'lot') { s.items.splice(idx, 1); if (it.kind === 'mg') mk('poly'); else if (it.kind === 'poly') mk('ingot'); else { s.bare += 8; this.on('wafers'); } return; }
    it.busy = 0; it.to = 0; it.x = p.x; it.z = p.z; it.at = m.type; it.as = m.slot; it.i++;
    if (it.i >= ROUTES[it.node].length) {
      s.items.splice(idx, 1); const n = NODES[it.node], y = Math.min(.995, this.yield(it.node) * (0.96 + this.rnd() * 0.08)), good = Math.floor(n.dpw * 1000 * y);
      s.chips[it.node] = (s.chips[it.node] || 0) + good; s.nodes[it.node].lots++; s.stats.lots++;
      s.last = { node: it.node, y, good, seed: Math.floor(this.rnd() * 1e9) }; this.on('lot', s.last);
    }
  }
  offer() {
    const s = this.s, un = NODE_ORDER.filter(n => s.nodes[n]); if (!un.length) return;
    const w = un.map((n, i) => (s.nodes[n].on && !this.missing(n).length ? 1 : .12) * (1 + i * 0.6)); let r = this.rnd() * w.reduce((a, b) => a + b, 0), k = 0; while ((r -= w[k]) > 0 && k < un.length - 1) k++;
    const node = un[k], n = NODES[node], cs = CUST.filter(c => c.likes.includes(node)), c = cs[Math.floor(this.rnd() * cs.length)] || CUST[0];
    const lots = Math.max(1, Math.round((0.6 + this.rnd() * 1.6) * (1 + s.rep / 28))), qty = Math.max(1000, Math.round(lots * n.dpw * 1000 * Math.min(.85, this.yield(node)) * 0.92 / 1000) * 1000);
    const mul = 1.08 + this.rnd() * 0.3 + s.upg.sales * 0.05, time = Math.round((130 + n.loops.length * 38 + lots * 42) / 10) * 10;
    s.offers.push({ id: s.nid++, c: CUST.indexOf(c), node, qty, pay: qty * this.price(node) * mul, time, exp: 100, mul }); this.on('offer');
  }
  event() {
    const s = this.s, r = this.rnd(), un = NODE_ORDER.filter(n => s.nodes[n]);
    if (r < .5) { const node = un[Math.floor(this.rnd() * un.length)]; s.ev = { node, mul: 1.4, left: 100 }; }
    else if (r < .75) { const ks = Object.keys(RES), k = ks[Math.floor(this.rnd() * ks.length)]; s.mult[k] = 2.5; s.ev = { res: k, left: 90 }; }
    else if (r < .9 && s.machines.length) { const m = s.machines[Math.floor(this.rnd() * s.machines.length)]; m.health = Math.max(5, m.health - 30); s.ev = { left: 6, hit: m.type }; }
    else { const v = Math.max(3, this.perMin() * .5); s.money += v; s.ev = { left: 8, gift: v }; }
    this.on('event', s.ev);
  }
  // เล่นย้อนเวลาที่ปิดเกมไว้ (ไม่เกิน 2 ชม.)
  catchUp(sec) {
    sec = Math.min(sec, 7200); const lots = this.s.stats.lots, h = this.on; this.offline = true; this.on = () => {};
    for (let t = 0; t < sec; t += 0.5) this.step(0.5);
    this.offline = false; this.on = h; return { sec, lots: this.s.stats.lots - lots };
  }
}
