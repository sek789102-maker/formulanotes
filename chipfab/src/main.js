import { World } from './world.js';
import { newGame, Sim, VERSION } from './sim.js';
import { RES, MACH, ORDER, BAY, NODES, NODE_ORDER, CUST, UPG, QUESTS, ROUTES, slotPos, HALF_D } from './data.js';
const $ = i => document.getElementById(i), hud = $('hud'), esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const M = v => (v < 0 ? '-' : '') + '$' + (Math.abs(v) >= 1000 ? (Math.abs(v) / 1000).toFixed(2) + 'B' : Math.abs(v) >= 100 ? Math.abs(v).toFixed(0) + 'M' : Math.abs(v) >= 1 ? Math.abs(v).toFixed(1) + 'M' : (Math.abs(v) * 1000).toFixed(0) + 'K');
const Q = v => v >= 1e6 ? (v / 1e6).toFixed(v >= 1e7 ? 0 : 1) + ' ล้านชิ้น' : Math.floor(v).toLocaleString('en') + ' ชิ้น', T = s => { s = Math.max(0, Math.ceil(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }, hex = c => '#' + c.toString(16).padStart(6, '0');
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } }, del(k) { try { localStorage.removeItem(k); } catch { } } };
const opt = Object.assign({ sound: true, q: 'auto' }, store.get('chipfab.opt'));

// ---------- เสียงสังเคราะห์ ----------
let ac; const snd = (f, d = .12, type = 'sine', v = .06, to) => { if (!opt.sound) return; try { ac ||= new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume(); const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + d); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(.0001, t + d); o.connect(g).connect(ac.destination); o.start(t); o.stop(t + d); } catch { } };
const chord = (...n) => n.forEach((f, i) => setTimeout(() => snd(f, .28, 'triangle', .07), i * 80));

const world = new World($('gl')); let sim, playing = false, speed = 1, tab = null, bay = null, selId = 0, key = '';
if (opt.q !== 'auto') setQ(opt.q);
function setQ(q) { opt.q = q; world.auto = q === 'auto'; world.ratio = Math.min(devicePixelRatio || 1, { auto: 2, high: 2.5, low: 1 }[q]); world.resize(); }
function toast(m, c = '') { const d = document.createElement('div'); d.className = c; d.textContent = m; $('toasts').append(d); while ($('toasts').children.length > 3) $('toasts').firstChild.remove(); setTimeout(() => d.remove(), 3200); }
function pop(txt, x, y, z) { const p = world.project(x, y, z); if (!p || !playing) return; const d = document.createElement('div'); d.className = 'pop'; d.textContent = txt; d.style.left = p[0] - 30 + 'px'; d.style.top = p[1] + 'px'; document.body.append(d); setTimeout(() => d.remove(), 1700); }

function on(e, d) {
  if (!playing) return;
  if (e === 'toast') { toast(d.m, d.bad ? 'bad' : ''); d.bad && snd(150, .15, 'square', .03); }
  else if (e === 'build') { world.syncMachines(sim.s.machines); snd(90, .35, 'sawtooth', .06, 40); chord(330, 440); focusM(d); }
  else if (e === 'upgrade') { chord(440, 660); toast(`${MACH[d.type].name} เป็นระดับ ${d.lv}`, 'good'); }
  else if (e === 'research') { chord(392, 523, 659, 784); toast(`วิจัยโหนด ${NODES[d].name} สำเร็จ`, 'good'); }
  else if (e === 'upg') { chord(440, 554, 659); toast(`อัปเกรด${UPG[d].name}แล้ว`, 'good'); }
  else if (e === 'ship') { world.truck('out', d.c); chord(523, 659, 988); pop('+' + M(d.pay), BAY.pack.x, 4, HALF_D + 2); toast(`${CUST[d.c].name} มารับชิปแล้ว ได้ ${M(d.pay)}`, 'good'); }
  else if (e === 'spot') { world.truck('out', CUST.findIndex(c => c.likes.includes(d.node))); chord(523, 659); toast(`ขายตลาดกลาง ${Q(d.q)} ได้ ${M(d.v)}`, 'good'); }
  else if (e === 'late') { snd(200, .4, 'sawtooth', .05, 90); toast(`ส่งงาน ${CUST[d.o.c].name} ไม่ทัน ถูกปรับ ${M(d.f)}`, 'bad'); }
  else if (e === 'quest') { chord(523, 784); toast(`สำเร็จ: ${d.t} รับ ${M(d.r)}`, 'good'); }
  else if (e === 'lot') { const p = slotPos('pack', 2); pop(Q(d.good), p.x, 3, p.z); snd(880, .1, 'sine', .035); }
  else if (e === 'buy') { snd(520, .08, 'triangle', .05); if (performance.now() - lastT > 9000) { lastT = performance.now(); world.truck('in'); } }
  else if (e === 'accept') snd(600, .12, 'triangle', .06, 800);
  else if (e === 'offer') snd(740, .1, 'sine', .03);
}
let lastT = -1e9;

// ---------- เมนูหลัก ----------
function showcase() {
  const s = newGame(true); for (const r in s.res) s.res[r] = 1000; s.upg = { clean: 2, autobuy: 1, autopm: 1, autoship: 1, oht: 2, store: 3, sales: 2 };
  const m = new Sim(s); for (const [t, n] of [['arc', 2], ['siemens', 2], ['cz', 2], ['saw', 1], ['dep', 3], ['track', 2], ['krf', 1], ['arfi', 2], ['euv', 2], ['hina', 1], ['etch', 3], ['implant', 2], ['metal', 2], ['metro', 1], ['pack', 1]]) for (let i = 0; i < n; i++) m.build(t);
  s.money = 99999; s.bare = 16; s.nodes.n5.on = false; s.nodes.n3.on = s.nodes.n2.on = s.nodes.n14a.on = true; for (const x of s.machines) if (!MACH[x.type].litho) x.lv = MACH[x.type].zone === 'fab' ? 4 : 2; m.offline = true; for (let i = 0; i < 500; i++) m.step(.25); m.offline = false; return s;
}
function menu() {
  playing = false; hud.hidden = $('walkui').hidden = true; $('title').hidden = false; if (world.walk) world.setWalk(false); closeP(); load(showcase(), false);
  const has = store.get('chipfab.save'); $('tb').innerHTML = (has ? `<button class="btn main" data-a="cont">เล่นต่อ</button><button class="btn" data-a="new">เริ่มใหม่</button>` : `<button class="btn main" data-a="start">เริ่มสร้างโรงงาน</button>`) + `<button class="btn gh" data-a="free">โหมดอิสระ</button>`;
}
function load(s, play = true) {
  sim = new Sim(s, on); world.syncMachines(s.machines); world.select(); playing = play; if (!play) return;
  $('title').hidden = true; hud.hidden = false; Object.assign(world.g, s.free ? { x: BAY.euv.x, z: 2, d: innerWidth < innerHeight ? 50 : 40, az: 0, el: .78 } : { x: BAY.siemens.x, z: 3, d: innerWidth < innerHeight ? 44 : 34, az: 0, el: .8 }); key = ''; ui(true);
}
const slotKey = () => sim.s.free ? 'chipfab.free' : 'chipfab.save'; function save() { if (playing && sim) { sim.s.saved = Date.now(); if (!store.set(slotKey(), sim.s) && !save.w) { save.w = 1; toast('เบราว์เซอร์นี้บันทึกเกมไม่ได้', 'bad'); } } }
function resume(k) { const s = store.get(k); if (!s || s.v !== VERSION) return toast('อ่านเซฟไม่ได้', 'bad'); load(s); away((Date.now() - (s.saved || Date.now())) / 1000); }
function away(sec) { if (sec < 60) return; const r = sim.catchUp(sec); world.syncMachines(sim.s.machines); if (r.lots) dialog(`<h2>ระหว่างที่คุณไม่อยู่</h2><p>โรงงานเดินเครื่องต่อ ${Math.floor(r.sec / 60)} นาที ผลิตได้ ${r.lots} กล่อง หรือ ${(r.lots * 1000).toLocaleString('en')} แผ่น ชิปรออยู่ในคลัง</p><div class="acts"><button class="btn" data-a="dx">ไปดูโรงงาน</button></div>`); }
function dialog(h) { $('dlg').innerHTML = `<div role="dialog">${h}</div>`; $('dlg').hidden = false; }
function settings() { dialog(`<h2>เมนู</h2><div class="row"><h3>เสียง</h3><button class="sw ${opt.sound ? 'on' : ''}" data-a="sound" aria-label="เสียง"></button></div><div class="row"><h3 class="full">ความละเอียดภาพ</h3><div class="acts full">${[['auto', 'อัตโนมัติ'], ['high', 'สูงสุด'], ['low', 'ประหยัดแบต']].map(([k, n]) => `<button class="btn ${opt.q === k ? '' : 'alt'}" data-a="q:${k}">${n}</button>`).join('')}</div></div><div class="row"><p class="full">1 กล่องในเกมเท่ากับเวเฟอร์ 1,000 แผ่น เวลาถูกย่อให้เร็วขึ้นมาก และรวมชั้นวงจรหลายสิบชั้นเหลือ 2–5 รอบ ส่วนลำดับขั้นตอน สมการ และสูตรคำนวณผลผลิตอิงของจริง ชื่อบริษัทลูกค้าเป็นชื่อสมมติ</p></div><div class="acts"><button class="btn" data-a="dx">เล่นต่อ</button><button class="btn alt" data-a="exit">บันทึกและออก</button></div>`); }

// ---------- แผงข้อมูล ----------
const IC = { mat: '<path d="M3 20h18L14 7l-3 5-2-2z"/>', mach: '<path d="M4 20V9l5 3V9l5 3V4h6v16zM8 16h2M14 16h2"/>', chips: '<rect x="6" y="6" width="12" height="12" rx="1"/><path d="M9 6V3M15 6V3M9 21v-3M15 21v-3M6 9H3M6 15H3M21 9h-3M21 15h-3"/>', orders: '<path d="M3 7h11v9H3zM14 10h4l3 3v3h-7zM7 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3zM17 19a1.5 1.5 0 100-3 1.5 1.5 0 000 3z"/>', rd: '<path d="M9 3h6M10 3v6l-5 9a2 2 0 002 3h10a2 2 0 002-3l-5-9V3M8 15h8"/>' }, TN = { mat: 'วัตถุดิบ', mach: 'เครื่องจักร', chips: 'ชิป', orders: 'ลูกค้า', rd: 'วิจัย' };
const can = c => sim.s.money >= c ? '' : 'no', ST = { run: ['กำลังทำงาน', 'ok'], idle: ['รอ', ''], block: ['หยุด', 'bad'], pm: ['กำลังซ่อม', ''] };
const wmaps = {}; function wmap(l) { const k = l.seed; if (wmaps[k]) return wmaps[k]; for (const i in wmaps) delete wmaps[i]; const c = document.createElement('canvas'); c.width = c.height = 224; const g = c.getContext('2d'); let s = l.seed % 2147483646 + 1; const R = () => (s = s * 16807 % 2147483647) / 2147483647; g.fillStyle = '#66777f'; g.beginPath(); g.arc(112, 112, 110, 0, 7); g.fill(); const n = Math.max(9, Math.min(26, Math.round(Math.sqrt(NODES[l.node].dpw) * 1.13))), d = 220 / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = 2 + i * d, y = 2 + j * d, r = Math.hypot(x + d / 2 - 112, y + d / 2 - 112); if (r > 108 - d * .6) continue; g.fillStyle = R() < l.y - (r / 108 - .6) * .12 ? '#3fd08a' : '#ef5a48'; g.fillRect(x + .7, y + .7, d - 1.4, d - 1.4); } return wmaps[k] = c.toDataURL(); }
const P = {
  mat() {
    const s = sim.s, cap = sim.cap(); return Object.keys(RES).map(k => { const r = RES[k], c = r.pack * sim.resPrice(k), v = s.res[k]; return `<div class="row"><div><h3><i class="dot" style="background:${hex(r.color)}"></i>${r.name}</h3><p>${r.info}</p></div><button class="btn ${can(c)}" data-a="buy:${k}">+${r.pack} ${r.unit}<small>${M(c)}</small></button><div class="bar full"><i class="${v < cap * .12 ? 'low' : ''}" style="width:${v / cap * 100}%"></i></div><p class="full" style="margin:0">มี ${v.toFixed(v < 10 ? 1 : 0)} / ${cap} ${r.unit}${s.mult[k] > 1 ? ' <span class="tag bad">ราคาแพงขึ้น 2.5 เท่า</span>' : ''}</p></div>`; }).join('')
      + `<div class="row"><div><h3>เวเฟอร์เปล่าสำเร็จรูป</h3><p>ในคลังมี ${s.bare} กล่อง ซื้อเพิ่มได้เมื่อโรงวัตถุดิบผลิตไม่ทัน</p></div><button class="btn alt" data-a="bare">+1 กล่อง<small>$550K</small></button></div>` + (s.money < 6 && !s.free && !s.loan ? `<div class="row"><div><h3>เงินกู้ธนาคาร</h3><p>รับ $20M หักคืนจากยอดขาย 20% จนครบ $24M</p></div><button class="btn go" data-a="loan">กู้เงิน</button></div>` : '') + (s.loan ? `<p class="txt">หนี้คงเหลือ ${M(s.loan)}</p>` : '');
  },
  mach() { return ORDER.map((k, i) => { const m = MACH[k], n = sim.count(k); return (i === 0 ? '<h4>โรงวัตถุดิบ</h4>' : k === 'dep' ? '<h4>ห้องสะอาด</h4>' : '') + `<div class="row"><div><h3>${m.name}</h3><p>${m.head}</p></div><button class="btn ${n ? 'alt' : can(m.cost)}" data-a="bay:${k}">${n ? `มี ${n}/${m.slots}` : 'ดูเครื่อง'}<small>${M(m.cost)}</small></button></div>`; }).join(''); },
  bay() {
    const k = bay, d = MACH[k], ms = sim.s.machines.filter(m => m.type === k).sort((a, b) => (b.id === selId) - (a.id === selId)), free = sim.freeSlot(k) !== undefined;
    return `<p class="txt"><b style="color:var(--ink)">${d.head}</b></p>` + ms.map(m => { const c = sim.upCost(m), st = ST[m.st], hp = Math.round(m.health); return `<div class="m ${m.id === selId ? 'sel' : ''}"><div class="hd"><span>ระดับ ${m.lv}</span><span class="tag ${st[1]}">${m.boost > 0 ? `เร่งแรง ${T(m.boost)}` : m.why || st[0]}</span></div><div class="kv"><span>งาน</span><div class="bar"><i class="run" style="width:${m.st === 'run' || m.st === 'pm' ? m.prog / m.dur * 100 : 0}%"></i></div><b>${m.done}</b><span>สภาพ</span><div class="bar"><i class="${hp < 35 ? 'low' : ''}" style="width:${hp}%"></i></div><b>${hp}%</b></div><div class="acts">${m.lv < 5 ? `<button class="btn ${can(c)}" data-a="up:${m.id}">อัปเกรด<small>+30% ${M(c)}</small></button>` : '<span class="tag ok">ระดับสูงสุด</span>'}<button class="btn alt" data-a="pm:${m.id}">ซ่อม<small>${M(sim.pmCost(m))}</small></button>${d.litho && m.st !== 'pm' ? `<button class="btn euv" data-a="tune:${m.id}">${d.use.tin ? 'ยิงหยดดีบุก' : 'จูนเลเซอร์'}<small>เร่ง 1.5 เท่า</small></button>` : ''}</div></div>`; }).join('')
      + (free ? `<button class="btn ${can(d.cost)} go" style="width:100%;margin:2px 0 14px" data-a="make:${k}">ซื้อและติดตั้ง ${M(d.cost)}<small>ว่าง ${d.slots - ms.length} จาก ${d.slots} ช่อง</small></button>` : '<p class="txt">ติดตั้งเต็มทุกช่องแล้ว อัปเกรดเครื่องเดิมได้</p>') + (d.eq ? `<p class="eq">${d.eq}</p>` : '') + `<p class="txt">${d.real}</p>` + (Object.keys(d.use).length ? `<p class="txt">ใช้ต่อรอบ: ${Object.entries(d.use).map(([r, n]) => `${RES[r].name} ${n} ${RES[r].unit} (มี ${sim.s.res[r].toFixed(1)})`).join(', ')}</p>` : '');
  },
  chips() {
    const s = sim.s, l = s.last; return (l ? `<div class="wm"><img src="${wmap(l)}" alt="แผนที่เวเฟอร์"><div><p>ล็อตล่าสุด ${NODES[l.node].name}</p><span class="big">${(l.y * 100).toFixed(1)}%</span><p>ดายดี (yield) ได้ ${Q(l.good)} สีแดงคือดายเสียจากฝุ่นและตำหนิ</p></div></div>` : '<p class="txt">ยังไม่มีล็อตที่ผลิตเสร็จ เมื่อเสร็จแล้วแผนที่ดายดีและดายเสียจะแสดงที่นี่</p>')
      + NODE_ORDER.filter(n => s.nodes[n]).reverse().map(n => { const d = NODES[n], q = s.chips[n] || 0, w = s.items.filter(i => i.node === n).length, mis = sim.missing(n); return `<div class="row"><div><h3><i class="dot" style="background:${hex(d.color)}"></i>${d.name} ${d.product}</h3><p>ในคลัง ${Q(q)}, กำลังผลิต ${w} กล่อง<br>yield คาดการณ์ ${(sim.yield(n) * 100).toFixed(0)}% ดายละ ${d.area} มม²</p>${mis.length ? `<span class="tag bad">ขาด ${mis.map(t => MACH[t].short).join(', ')}</span>` : ''}</div><button class="sw ${s.nodes[n].on ? 'on' : ''}" data-a="tog:${n}" aria-label="เปิดผลิต ${d.name}"></button>${q >= 1 ? `<button class="btn alt full" data-a="spot:${n}">ขายตลาดกลางทั้งหมด ${M(q * sim.price(n) * .72)}<small>ราคาต่ำกว่าขายให้ลูกค้า</small></button>` : ''}</div>`; }).join('');
  },
  orders() {
    const s = sim.s; return `<p class="txt">ความเชื่อถือ ${Math.round(s.rep)}/100 ส่งแล้ว ${s.stats.shipped} งาน ยิ่งสูงออเดอร์ยิ่งใหญ่</p>` + `<h4>งานที่รับไว้ ${s.orders.length}/${sim.maxOrders()}</h4>` + (s.orders.map(o => { const q = s.chips[o.node] || 0, ok = q >= o.qty; return `<div class="m"><div class="hd"><span><i class="dot" style="background:${hex(CUST[o.c].color)}"></i>${CUST[o.c].name}</span><span class="tag ${o.left < 45 ? 'bad' : ''}">เหลือ ${T(o.left)}</span></div><div class="kv"><span>${NODES[o.node].name}</span><div class="bar"><i class="${ok ? 'run' : ''}" style="width:${Math.min(100, q / o.qty * 100)}%"></i></div><b>${Q(o.qty)}</b></div><button class="btn ${ok ? 'go' : 'no'}" data-a="ship:${o.id}">${ok ? 'ส่งของรับ' : 'ชิปยังไม่ครบ'} ${M(o.pay)}</button></div>`; }).join('') || '<p class="txt">ยังไม่ได้รับงาน</p>')
      + '<h4>บริษัทที่เข้ามาขอซื้อ</h4>' + (s.offers.map(o => { const miss = !s.nodes[o.node] || sim.missing(o.node).length; return `<div class="m"><div class="hd"><span><i class="dot" style="background:${hex(CUST[o.c].color)}"></i>${CUST[o.c].name}</span><b class="num">${M(o.pay)}</b></div><div style="font-size:14px;color:var(--mut)">${NODES[o.node].product} ${NODES[o.node].name} จำนวน ${Q(o.qty)} ภายใน ${T(o.time)} นาที ${miss ? '<span class="tag bad">เครื่องยังไม่ครบ</span>' : `<span class="tag ok">สูงกว่าตลาด ${Math.round((o.mul - 1) * 100)}%</span>`}</div><div class="acts"><button class="btn" data-a="acc:${o.id}">รับงาน</button><button class="btn alt" data-a="rej:${o.id}">ปฏิเสธ</button></div></div>`; }).join('') || `<p class="txt">${s.stats.lots ? 'กำลังรอบริษัทติดต่อเข้ามา' : 'ผลิตชิปล็อตแรกให้ได้ก่อน แล้วบริษัทจะเริ่มติดต่อเข้ามา'}</p>`);
  },
  rd() {
    const s = sim.s; let nx = 1; return '<h4>โหนดการผลิต</h4>' + NODE_ORDER.map(n => { const d = NODES[n], h = s.nodes[n], open = !h && nx; if (!h) nx = 0; const li = [...new Set(d.loops.flat())].map(t => MACH[t].short).join(' + '); return `<div class="row"><div><h3>${d.name} ${d.product}</h3><p>ใช้ ${li}, เวเฟอร์ละ $${d.wafer.toLocaleString('en')}</p></div>${h ? '<span class="tag ok">วิจัยแล้ว</span>' : open ? `<button class="btn ${can(d.rd)}" data-a="res:${n}">วิจัย<small>${M(d.rd)}</small></button>` : `<span class="tag">${M(d.rd)}</span>`}</div>`; }).join('')
      + '<h4>อัปเกรดโรงงาน</h4>' + Object.keys(UPG).map(k => { const u = UPG[k], l = s.upg[k]; return `<div class="row"><div><h3>${u.name}${u.max > 1 ? ` ${l}/${u.max}` : ''}</h3><p>${u.desc[Math.min(l, u.max - 1)]}</p></div>${l >= u.max ? '<span class="tag ok">ครบแล้ว</span>' : `<button class="btn ${can(u.cost[l])}" data-a="upg:${k}">ซื้อ<small>${M(u.cost[l])}</small></button>`}</div>`; }).join('');
  },
};
function openP(t, b) { tab = t; bay = b || null; $('panel').hidden = false; hud.classList.add('open'); $('pt').textContent = b ? MACH[b].name : TN[t]; key = ''; ui(true); $('pb').scrollTop = 0; }
function closeP() { tab = bay = null; selId = 0; $('panel').hidden = true; hud.classList.remove('open'); world.select(); if (sim && playing) ui(true); }
function focusM(m) { selId = m.id; world.select(m.type, m.slot); world.focus(m.type, m.slot, true); openP('bay', m.type); }
function goBay(k) { const m = sim.s.machines.find(m => m.type === k); if (m) return focusM(m); const s = sim.freeSlot(k); selId = 0; world.select(k, s); world.focus(k, s, true); openP('bay', k); }

let down = false; const set = (el, h) => { if (el._h !== h) { el._h = h; el.innerHTML = h; } };
function ui(force) {
  if (down && !force) return; const s = sim.s; $('money').textContent = s.free ? 'ไม่จำกัด' : M(s.money); $('rate').textContent = sim.perMin() > .05 ? `+${M(sim.perMin())} ต่อนาที` : 'ยังไม่มีรายได้';
  const e = s.ev; $('ev').hidden = !e; if (e) $('ev').textContent = e.text + (e.left > 10 ? ` (${T(e.left)})` : ''); $('speed').textContent = speed + '×';
  const q = !s.free && QUESTS[s.quest]; $('quest').hidden = !q; if (q) set($('quest'), `<b>${q.t}</b><span>${q.d}</span><em>รางวัล ${M(q.r)}</em>`);
  const ready = s.orders.filter(o => (s.chips[o.node] || 0) >= o.qty).length + s.offers.length, low = Object.keys(RES).filter(r => s.machines.some(m => m.st === 'block' && m.need === r)).length;
  set($('nav'), Object.keys(TN).map(k => `<button class="${tab === k || tab === 'bay' && k === 'mach' ? 'on' : ''}" data-a="tab:${k}"><svg viewBox="0 0 24 24">${IC[k]}</svg>${TN[k]}${k === 'orders' && ready ? `<i>${ready}</i>` : k === 'mat' && low ? `<i>!</i>` : ''}</button>`).join(''));
  if (!tab) { const c = {}; for (const i of s.items) { const t = sim.nextType(i); c[t] = (c[t] || 0) + 1; } set($('flow'), ORDER.filter(k => sim.count(k)).map(k => { const ms = s.machines.filter(m => m.type === k), st = ms.some(m => m.st === 'block') ? 'block' : ms.some(m => m.st === 'run') ? 'run' : 'idle'; return `<button data-a="bay:${k}"><s class="${st}"></s>${MACH[k].short}${c[k] ? `<u>${c[k]}</u>` : ''}</button>`; }).join('')); $('flow').hidden = !s.machines.length; }
  else if (P[tab]) set($('pb'), P[tab]());
}

// ---------- มินิเกมยิงหยดดีบุก ----------
let mg = null; function tune(m) {
  if (m.boost > 5) return toast('เครื่องกำลังเร่งอยู่แล้ว'); const tin = !!MACH[m.type].use.tin; $('mini').innerHTML = `<div><h2>${tin ? 'ยิงเลเซอร์ให้โดนหยดดีบุก' : 'จูนลำแสงให้ตรงช่อง'}</h2><p>${tin ? 'กดตอนหยดดีบุกผ่านจุดโฟกัส ยิง 5 นัด' : 'กดตอนแสงอยู่กลางเป้า ยิง 5 นัด'}</p><canvas></canvas><button class="btn" data-a="fire">ยิง</button></div>`; $('mini').hidden = false;
  const c = $('mini').querySelector('canvas'), r = c.getBoundingClientRect(), k = Math.min(devicePixelRatio, 2); c.width = r.width * k; c.height = r.height * k; mg = { m, tin, c, g: c.getContext('2d'), k, w: r.width, h: r.height, y: -.1, v: .62, shots: 5, hits: 0, fl: 0, las: 0, end: 0, miss: 0 };
}
function fire() { if (!mg || mg.end || mg.wait) return; const d = Math.abs(mg.y - .5); mg.las = 1; mg.shots--; mg.wait = .5; if (d < .075) { mg.hits++; mg.fl = d < .035 ? 1.4 : 1; mg.hit = 1; snd(1300, .25, 'sawtooth', .06, 180); } else { mg.miss = 1; snd(140, .2, 'square', .04); } if (!mg.shots) mg.end = 1.3; }
function drawMini(dt) {
  const o = mg, g = o.g, w = o.w, h = o.h, cx = w * .52, cy = h * .5; if (o.end && (o.end -= dt) <= 0) { const sec = o.hits * 18; if (sec) { sim.boost(o.m, sec); toast(`โดน ${o.hits} จาก 5 เครื่องเร่งผลิต ${sec} วินาที`, 'good'); chord(523, 659, 880); } else toast('ยังไม่โดน ลองใหม่ได้'); $('mini').hidden = true; mg = null; return; }
  if (o.wait) { o.wait -= dt; if (o.wait <= 0) { o.wait = 0; o.hit = o.miss = 0; o.y = -.08; o.v = .5 + Math.random() * .5; } } if (!o.hit) o.y += o.v * dt; if (o.y > 1.1) { o.y = -.08; o.v = .5 + Math.random() * .5; } o.fl *= Math.exp(-dt * 4); o.las *= Math.exp(-dt * 7);
  g.setTransform(o.k, 0, 0, o.k, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = 'round'; const C = o.tin ? '154,123,255' : '80,150,255';
  g.strokeStyle = '#8f9bb8'; g.lineWidth = 12; g.beginPath(); g.arc(cx + h * .1, cy, h * .42, Math.PI * .72, Math.PI * .97); g.stroke(); g.beginPath(); g.arc(cx + h * .1, cy, h * .42, Math.PI * 1.03, Math.PI * 1.28); g.stroke(); g.fillStyle = '#6b7690'; g.fillRect(cx - 14, 0, 28, 16); g.fillRect(cx - 18, h - 14, 36, 14); g.fillStyle = '#a8412c'; g.fillRect(0, cy - 20, w * .12, 40);
  if (o.las > .03) { g.strokeStyle = `rgba(255,80,40,${o.las})`; g.lineWidth = 7 * o.las + 1; g.beginPath(); g.moveTo(w * .12, cy); g.lineTo(o.hit ? cx : w, cy); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,.55)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, 22, 0, 7); g.moveTo(cx - 34, cy); g.lineTo(cx - 26, cy); g.moveTo(cx + 26, cy); g.lineTo(cx + 34, cy); g.stroke();
  if (o.fl > .02) { const R = h * .55 * o.fl + 20, a = g.createRadialGradient(cx, cy, 0, cx, cy, R); a.addColorStop(0, `rgba(255,255,255,${Math.min(1, o.fl)})`); a.addColorStop(.25, `rgba(${C},${Math.min(.9, o.fl)})`); a.addColorStop(1, `rgba(${C},0)`); g.fillStyle = a; g.fillRect(0, 0, w, h); g.strokeStyle = `rgba(${C},${Math.min(1, o.fl)})`; g.lineWidth = 3; for (const a of [-.42, -.2, 0, .2, .42]) { g.beginPath(); g.moveTo(cx - h * .3, cy + a * h * .75); g.lineTo(w * .97, cy + a * 14); g.stroke(); } }
  if (!o.hit) { const y = o.y * h; g.fillStyle = o.miss ? '#8894a8' : '#eef4fb'; g.beginPath(); g.arc(cx, y, 9, 0, 7); g.fill(); g.fillStyle = '#ffffffaa'; g.beginPath(); g.arc(cx - 3, y - 3, 3, 0, 7); g.fill(); }
  for (let i = 0; i < 5; i++) { g.fillStyle = i < o.hits ? '#9a7bff' : i < 5 - o.shots ? '#ef5a48' : '#ffffff40'; g.beginPath(); g.arc(w - 18 - (4 - i) * 20, 14, 6, 0, 7); g.fill(); }
}

// ---------- คำสั่งจากปุ่ม ----------
const A = {
  tab: k => tab === k ? closeP() : openP(k), close: () => { closeP(); if (world.g.d < 24) Object.assign(world.g, { d: innerWidth < innerHeight ? 34 : 27, el: .74, az: 0 }); }, menu: settings, speed: () => { speed = speed % 3 + 1; ui(true); }, bay: goBay, buy: k => sim.buyRes(k), bare: () => sim.buyBare(), loan: () => sim.borrow(), make: k => sim.build(k), up: i => sim.upgrade(sim.mach(+i)), pm: i => { const m = sim.mach(+i); sim.service(m) ? toast(m.pmq ? 'จะซ่อมทันทีที่งานนี้เสร็จ' : 'ช่างกำลังซ่อม') : m.health > 97 && toast('เครื่องยังสภาพดี'); }, tune: i => tune(sim.mach(+i)), fire,
  tog: n => { sim.s.nodes[n].on = !sim.s.nodes[n].on; }, spot: n => sim.sellSpot(n), acc: i => sim.accept(+i), rej: i => sim.reject(+i), ship: i => sim.deliver(+i) || toast('ชิปยังไม่ครบ', 'bad'), res: n => sim.research(n), upg: k => sim.buyUpg(k),
  quest: () => { const g = QUESTS[sim.s.quest]?.go; if (!g) return; if (g.startsWith('bay:')) { let k = g.slice(4); if (sim.count(k)) k = { dep: 'track', etch: ['implant', 'metal', 'pack'].find(t => !sim.count(t)) }[k] || k; goBay(k); } else openP(g); },
  walk: () => { const w = !world.walk; if (w) closeP(); world.setWalk(w); hud.hidden = w; $('walkui').hidden = !w; }, inspect: () => { const m = near; A.walk(); if (m) focusM(m); },
  start: () => load(newGame()), cont: () => resume('chipfab.save'), new: () => dialog('<h2>เริ่มใหม่?</h2><p>เซฟเดิมจะถูกลบและกู้คืนไม่ได้</p><div class="acts"><button class="btn alt" data-a="dx">ยกเลิก</button><button class="btn" style="background:var(--bad)" data-a="wipe">ลบแล้วเริ่มใหม่</button></div>'), wipe: () => { $('dlg').hidden = true; store.del('chipfab.save'); load(newGame()); save(); }, free: () => { store.get('chipfab.free') ? resume('chipfab.free') : load(sim.s.free ? sim.s : showcase()); },
  dx: () => { $('dlg').hidden = true; }, exit: () => { save(); $('dlg').hidden = true; menu(); }, sound: () => { opt.sound = !opt.sound; store.set('chipfab.opt', opt); settings(); }, q: k => { setQ(k); store.set('chipfab.opt', opt); settings(); },
};
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (!b) return; const [a, v] = b.dataset.a.split(':'); if (a !== 'fire') snd(420, .04, 'triangle', .03); A[a](v); if (playing) ui(true); });
addEventListener('pointerdown', () => down = true, true); for (const n of ['pointerup', 'pointercancel']) addEventListener(n, () => setTimeout(() => down = false, 60), true);
addEventListener('keydown', e => { if (mg && e.code === 'Space') { e.preventDefault(); fire(); } if (world.walk) { const k = { KeyW: ['mz', -1], KeyS: ['mz', 1], KeyA: ['mx', -1], KeyD: ['mx', 1] }[e.code]; if (k) world.walk[k[0]] = k[1]; } if (e.code === 'Escape') window.__back(); }); addEventListener('keyup', e => { if (world.walk) { const k = { KeyW: 'mz', KeyS: 'mz', KeyA: 'mx', KeyD: 'mx' }[e.code]; if (k) world.walk[k] = 0; } });
// ปุ่มย้อนกลับของ Android: คืนค่า true ถ้าเกมจัดการแล้ว
window.__back = () => { if (mg) { mg = null; $('mini').hidden = true; } else if (!$('dlg').hidden) $('dlg').hidden = true; else if (world.walk) A.walk(); else if (tab) closeP(); else if (playing) settings(); else return false; return true; };

// ---------- สัมผัส: ลาก = เลื่อน, สองนิ้ว = ซูม/หมุน/เอียง, แตะ = เลือก ----------
const pt = new Map(), cvs = $('gl'); let moved = 0, two = null; cvs.addEventListener('contextmenu', e => e.preventDefault());
cvs.addEventListener('pointerdown', e => { cvs.setPointerCapture(e.pointerId); pt.set(e.pointerId, [e.clientX, e.clientY]); if (pt.size === 1) moved = 0; two = null; });
cvs.addEventListener('pointermove', e => {
  const p = pt.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; p[0] = e.clientX; p[1] = e.clientY; moved += Math.abs(dx) + Math.abs(dy);
  if (world.walk) { world.walk.yaw -= dx * .0052; world.walk.pitch = Math.max(-1.1, Math.min(1.1, world.walk.pitch - dy * .0045)); return; } if (!playing) return;
  if (pt.size === 1) { if (e.buttons === 2 || e.shiftKey) world.turn(-dx * .006, dy * .005); else if (moved > 7) world.pan(dx, dy); }
  else if (pt.size === 2) { const [a, b] = [...pt.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), an = Math.atan2(a[1] - b[1], a[0] - b[0]), my = (a[1] + b[1]) / 2; if (two) { world.zoom(two.d / d); let t = an - two.an; if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; world.turn(t, (my - two.my) * .004); } two = { d, an, my }; moved = 99; }
});
const up = e => { if (!pt.delete(e.pointerId)) return; two = null; if (e.type === 'pointerup' && moved < 9 && playing && !world.walk && !pt.size) { const b = world.pick(e.clientX, e.clientY); if (b) { if (b.id) focusM(sim.mach(b.id)); else { selId = 0; world.select(b.type, b.slot); world.focus(b.type, b.slot, true); A.make = k => sim.build(k, b.type === k && !sim.s.machines.some(m => m.type === k && m.slot === b.slot) ? b.slot : undefined); openP('bay', b.type); } snd(500, .05, 'triangle', .04); } else if (tab) closeP(); } };
cvs.addEventListener('pointerup', up); cvs.addEventListener('pointercancel', up); cvs.addEventListener('wheel', e => { e.preventDefault(); if (playing && !world.walk) world.zoom(Math.exp(e.deltaY * .001)); }, { passive: false });
const joy = $('joy'); let jid = null; const jm = e => { const r = joy.getBoundingClientRect(); let x = (e.clientX - r.left) / r.width * 2 - 1, y = (e.clientY - r.top) / r.height * 2 - 1; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } joy.firstChild.style.transform = `translate(${x * 40}px,${y * 40}px)`; if (world.walk) { world.walk.mx = x; world.walk.mz = y; } };
joy.addEventListener('pointerdown', e => { jid = e.pointerId; joy.setPointerCapture(jid); jm(e); }); joy.addEventListener('pointermove', e => e.pointerId === jid && jm(e)); for (const n of ['pointerup', 'pointercancel']) joy.addEventListener(n, () => { jid = null; joy.firstChild.style.transform = ''; if (world.walk) world.walk.mx = world.walk.mz = 0; });
addEventListener('resize', () => world.resize());

// ---------- วงรอบหลัก ----------
let last = performance.now(), tu = 0, ts = 0, near = null, hid = 0; world.offset = [0, 0];
document.addEventListener('visibilitychange', () => { if (document.hidden) { save(); hid = Date.now(); } else { last = performance.now(); if (playing && hid) away((Date.now() - hid) / 1000); hid = 0; } }); addEventListener('pagehide', save);
function loop(now) {
  requestAnimationFrame(loop); const dt = Math.min(.1, (now - last) / 1000); last = now; if (!sim) return;
  if (!mg && $('dlg').hidden) for (let i = 0; i < speed; i++) sim.step(dt); if (mg) drawMini(dt);
  if (!playing) { const t = now / 1000; Object.assign(world.g, { x: BAY.euv.x - 5 + Math.sin(t * .06) * 14, z: 2, y: 1, d: innerWidth < innerHeight ? 34 : 27, az: -.35 + Math.sin(t * .05) * .3, el: .5 }); }
  const po = tab && innerWidth > innerHeight, tx = po ? Math.min(400, innerWidth / 2) / 2 : 0, ty = tab && !po ? innerHeight * .26 : !playing ? innerHeight * .13 : 0, o = world.offset; o[0] += (tx - o[0]) * Math.min(1, dt * 8); o[1] += (ty - o[1]) * Math.min(1, dt * 8);
  world.frame(sim, dt); if (!playing) return;
  if ((tu += dt) > .25) { tu = 0; if (world.walk) { const w = world.walk; near = null; let bd = 4.2; for (const m of sim.s.machines) { const p = slotPos(m.type, m.slot), s = MACH[m.type].size, d = Math.hypot(Math.max(0, Math.abs(w.x - p.x) - s[0] / 2), Math.max(0, Math.abs(w.z - p.z) - s[2] / 2)); if (d < bd) { bd = d; near = m; } } $('inspect').hidden = !near; if (near) $('inspect').textContent = 'ดู' + MACH[near.type].name; } else ui(); }
  if ((ts += dt) > 10) { ts = 0; save(); }
}
window.__game = { get sim() { return sim; }, world, A };
(document.fonts?.load ? Promise.race([Promise.all(['600 40px "Chakra Petch"', '500 15px "IBM Plex Sans Thai"'].map(f => document.fonts.load(f, 'กA'))), new Promise(r => setTimeout(r, 1500))]) : Promise.resolve()).catch(() => { }).then(() => { menu(); requestAnimationFrame(loop); });
