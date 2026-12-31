// บอตเล่นเกมเพื่อดูจังหวะความก้าวหน้า
import { newGame, Sim } from '../src/sim.js'; import { MACH, NODES, NODE_ORDER, UPG, RES, ROUTES } from '../src/data.js';
let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const s = newGame(), sim = new Sim(s, (e, d) => { if (['quest', 'research'].includes(e)) log(e, d.t || d); }); sim.rnd = rnd;
const log = (...a) => console.log((s.t / 60).toFixed(1).padStart(6), 'm  $' + s.money.toFixed(0).padStart(5), ...a);
const base = ['arc','siemens','cz','saw','dep','track','krf','etch','implant','metal','pack']; let act = 0;
while (s.t < 60 * 60 * 5) {
  sim.step(.1); if ((act -= .1) > 0) continue; act = 4;                     // ผู้เล่นทำ 1 อย่างทุก 4 วินาที
  for (const r in RES) if (s.res[r] < 15 && (r !== 'tin' || sim.count('euv')) && s.money > 2) sim.buyRes(r, 2);
  for (const o of [...s.orders]) sim.deliver(o.id);
  for (const o of [...s.offers]) if (s.orders.length < sim.maxOrders() && !sim.missing(o.node).length) sim.accept(o.id);
  for (const n in s.chips) if (!s.orders.some(o => o.node === n) && s.chips[n] > NODES[n].dpw * 1000) sim.sellSpot(n);
  for (const m of s.machines) if (m.health < 40) sim.service(m);
  const miss = base.find(t => !sim.count(t)); if (miss) { if (s.money > MACH[miss].cost) sim.build(miss); continue; }
  if (s.stats.lots < 2) continue;
  const nx = NODE_ORDER.find(n => !s.nodes[n]);
  if (nx && s.stats.shipped > 1) { const need = [...new Set(ROUTES[nx].map(r => r.s))].filter(t => !sim.count(t)); const c = need.reduce((a, t) => a + MACH[t].cost, 0) + NODES[nx].rd; if (s.money > c + 5) { need.forEach(t => { sim.build(t); log('build', t); }); sim.research(nx); for (const n of NODE_ORDER.slice(0, -1)) if (s.nodes[n] && NODE_ORDER.indexOf(n) < NODE_ORDER.indexOf(nx) - 1) s.nodes[n].on = false; continue; } }
  const load = {}; for (const i of s.items) { const t = sim.nextType(i); load[t] = (load[t] || 0) + 1; }
  const b = Object.keys(load).filter(t => load[t] > 2.2 * sim.count(t)).sort((a, b) => load[b] / sim.count(b) - load[a] / sim.count(a))[0];
  const goal = nx ? NODES[nx].rd : 0;
  if (b && sim.freeSlot(b) !== undefined && MACH[b].cost < s.money * .4) { sim.build(b); continue; }
  for (const k in UPG) if (s.upg[k] < UPG[k].max && UPG[k].cost[s.upg[k]] < s.money * .3) { sim.buyUpg(k); break; }
  if (Math.floor(s.t) % 300 < 4) log('…', sim.perMin().toFixed(0) + '/min', 'wip', sim.wip(), 'bare', s.bare, 'lots', s.stats.lots, 'ship', s.stats.shipped, 'fail', s.stats.failed, 'mach', s.machines.length);
}
