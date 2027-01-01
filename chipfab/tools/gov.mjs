// จำลองตัวคุมความละเอียดกับเครื่องหลายแบบ: node tools/gov.mjs   เวลาเฟรม = max(CPU, คงที่ + พิกเซล) ปัดตามจอ
import { World, LIVE } from '../src/world.js';
const M = { 'Mali-G52 (เครื่องผู้ใช้)': { a: 13, b: 46, cpu: 11, hz: 60, n: 5 }, 'เครื่องอ่อนกว่า': { a: 20, b: 80, cpu: 16, hz: 60, n: 5 }, 'เครื่องกลาง': { a: 6, b: 18, cpu: 8, hz: 60, n: 5 }, 'เรือธง 120 Hz': { a: 2, b: 4, cpu: 4, hz: 120, n: 5 }, 'ติดที่ CPU': { a: 5, b: 10, cpu: 32, hz: 60, n: 5 }, 'คอมพิวเตอร์ไม่มีการ์ดจอ': { a: 60, b: 300, cpu: 10, hz: 60, n: 0 } };
let bad = 0; for (const [k, m] of Object.entries(M)) {
  const w = Object.assign(Object.create(World.prototype), { auto: true, n: m.n, gov: { n: 0, s: 0, hold: 0 } }), log = [[0, m.n]]; w.onN = n => log.push([+t.toFixed(1), n]); let t = 0, f = 0, sum = 0, fn = 0, R = 1; const rnd = () => (R = R * 16807 % 2147483647) / 2147483647, v = 1000 / m.hz; let debt = 0;
  while (t < 180) { const s = LIVE[w.n], g = Math.max(m.cpu, m.a + m.b * s * s * (w.n ? 1 : 2.2)) * (.92 + rnd() * .16); debt += g; const q = Math.max(1, Math.ceil(debt / v - .35)); debt = Math.max(-v, debt - q * v); const d = q * v; t += d / 1e3; if (t > 60) { sum += d; fn++; } w.govern(d / 1e3, true); }
  const fps = 1000 * fn / sum, late = log.filter(l => l[0] > 20).length; if (late > 6) bad++; console.log(k.padEnd(26), `สุดท้าย ${Math.round(LIVE[w.n] * 100)}%${w.n ? '' : ' แสงเต็ม'}  ${fps.toFixed(0)} ภาพ/วิ  เปลี่ยนระดับ ${log.length - 1} ครั้ง (หลัง 20 วิ ${late})  ` + log.slice(0, 12).map(l => l.join('s:')).join(' ')); }
process.exit(bad ? 1 : 0);
