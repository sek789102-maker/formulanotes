// ลดรูปโมเดลล่วงหน้าหลายระดับ ทีละชิ้นส่วน: ตอนเล่นเลือกระดับที่ผิดจากของจริงไม่ถึงหนึ่งพิกเซล จึงมองไม่เห็นความต่าง
import { MeshoptSimplifier as MS, MeshoptEncoder as ME } from 'meshoptimizer'; await MS.ready; await ME.ready;
export const ERR = [.008, .025, .07, .2], ERRM = [.003, .01, .03, .08, .2]; // ERRM ใช้กับเครื่องจักรซึ่งดูใกล้กว่า
// แปลงเรขาคณิตที่รวมแล้วให้อยู่ในรูปเดียวกับแม่แบบ
export const fromGeo = g => { const a = g.attributes, n = Float32Array.from({ length: a.position.count * 3 }, (_, i) => a.normal.array[(i / 3 | 0) * 4 + i % 3] / 127); return { p: a.position.array, n, m: a.aM.array, i: [g.index.array, [], []], ao: Uint8Array.from({ length: a.position.count }, (_, i) => a.aB.array[i * 4]) }; };
const varint = a => { const o = []; let p = 0; for (const v of a) { let d = v - p; p = v; d = d < 0 ? -d * 2 - 1 : d * 2; while (d > 127) { o.push(d & 127 | 128); d >>= 7; } o.push(d); } return Uint8Array.from(o); };
// binOf(x, z) = ฉากช่องไหน (ต้องตรงกับ world.chunks) จุดยอดบนรอยแบ่งถูกล็อกไว้ ภาพจึงไม่แตกแม้สองฝั่งใช้คนละระดับ
export function lods(T, ao, glow, bins = 1, binOf = () => 0, err = ERR) {
  const nv = T.p.length / 3, SN = 2000, F = Float32Array.from(T.p), P = F.map(v => Math.round(v * SN) / SN), I0 = Uint32Array.from([...T.i[0], ...T.i[1], ...T.i[2]]), mp = new Map(), rp = new Uint32Array(nv), nb = bins;
  for (let v = 0; v < nv; v++) { const q = P[v * 3] + ',' + P[v * 3 + 1] + ',' + P[v * 3 + 2] + ',' + T.m[v * 4 + 3]; let r = mp.get(q); if (r === undefined) mp.set(q, r = v); rp[v] = r; }
  const uf = Int32Array.from({ length: nv }, (_, i) => i), f = x => { while (uf[x] !== x) x = uf[x] = uf[uf[x]]; return x; }; for (let i = 0; i < I0.length; i += 3) { const a = f(rp[I0[i]]); uf[f(rp[I0[i + 1]])] = a; uf[f(rp[I0[i + 2]])] = f(a); }
  const C = new Map(), bin = new Int8Array(nv).fill(-1), lock = new Uint8Array(nv); for (let i = 0; i < I0.length; i += 3) { const k = binOf((F[I0[i] * 3] + F[I0[i + 1] * 3] + F[I0[i + 2] * 3]) / 3, (F[I0[i] * 3 + 2] + F[I0[i + 1] * 3 + 2] + F[I0[i + 2] * 3 + 2]) / 3); for (let j = 0; j < 3; j++) { const r = rp[I0[i + j]]; if (bin[r] < 0) bin[r] = k; else if (bin[r] !== k) lock[r] = 1; } const c = f(rp[I0[i]]) * nb + k; let L = C.get(c); if (!L) C.set(c, L = []); L.push(I0[i], I0[i + 1], I0[i + 2]); }
  const out = err.map(() => Array.from({ length: nb }, () => [])), loc = new Int32Array(nv).fill(-1);
  for (const [c, G] of C) {
    const vs = [], bn = c % nb; let J = new Uint32Array(G.length), locked = 0; G.forEach((v, i) => { if (loc[v] < 0) { loc[v] = vs.length; vs.push(v); } J[i] = loc[v]; }); const n = vs.length, p = new Float32Array(n * 3), A = new Float32Array(n * 5), lk = new Uint8Array(n), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    vs.forEach((v, i) => { for (let k = 0; k < 3; k++) { p[i * 3 + k] = P[v * 3 + k]; lo[k] = Math.min(lo[k], P[v * 3 + k]); hi[k] = Math.max(hi[k], P[v * 3 + k]); A[i * 5 + k] = T.n[v * 3 + k]; } A[i * 5 + 3] = ao[v] / 255; A[i * 5 + 4] = glow ? glow[v] / 255 : 0; locked |= lk[i] = lock[rp[v]]; loc[v] = -1; }); const d = Math.max(...hi.map((h, k) => h - lo[k])), em = T.m[vs[0] * 4 + 2] > 128, flat = hi[1] - lo[1] < .05 ? Math.max(.0004, (hi[1] - lo[1]) * .15) : 1; // แผ่นบางแนวนอน (เส้นบนพื้น) ห้ามยุบจนจมลงไปในผิวข้างใต้
    err.forEach((e, q) => { if (!J.length) return; if (!em && !locked && d < e * 1.2) { J = new Uint32Array(0); return; } if (J.length > 6) { const r = MS.simplifyWithAttributes(J, p, 3, A, 5, [e / 1.4, e / 1.4, e / 1.4, e / .13, e / .16], lk, 0, Math.min(e, flat), ['ErrorAbsolute', 'Permissive'])[0]; if (r.length) J = r; } for (const i of J) out[q][bn].push(vs[i]); });
  }
  const R = []; for (const L of out) for (const a of L) { const I = Uint32Array.from(a); if (I.length && !process.env.NR) { const mx = I.reduce((x, y) => Math.max(x, y), 0) + 1, J = I.slice(), [re] = ME.reorderMesh(J, true, true), inv = new Uint32Array(mx); re.forEach((n, o) => { if (n < mx) inv[n] = o; }); for (let i = 0; i < J.length; i++) J[i] = inv[J[i]]; R.push(varint(J)); R.at(-1).n = J.length / 3; } else { R.push(varint(I)); R.at(-1).n = I.length / 3; } } return R;
}
// โมเดลไกล: เหลือไม่กี่ร้อยสามเหลี่ยม ใช้เมื่อเครื่องอยู่ไกลจนสูงไม่กี่สิบพิกเซล
export function farOf(T, tri = 300) {
  const I = Uint32Array.from([...T.i[0], ...T.i[1], ...T.i[2]].filter((_, i, a) => T.m[a[i - i % 3] * 4 + 2] < 128)), P = Float32Array.from(T.p), [J] = MS.simplifySloppy(I, P, 3, null, tri * 3, .2), r = varint(J); r.n = J.length / 3; return r;
}
