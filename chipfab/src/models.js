// โมเดลเครื่องจักร: static() = โครงเครื่อง (รวมก้อนเดียว) , live() = ชิ้นส่วนที่ขยับและแสง
import { Builder, beam } from './geo.js';
import { MACH } from './data.js';
const W = 0xeef1f0, W2 = 0xdde3e3, G = 0xaab4b7, D = 0x2a3236, DK = 0x171c20, ST = 0xc4ccd0, CU = 0xd58a52, PI = Math.PI;

// ตู้เครื่องแบบผ่าหน้า: ครึ่งหลังทึบ ครึ่งหน้าโปร่งเห็นกลไกข้างใน
function cabinet(b, w, h, d, acc, o = {}) {
  const zi = o.zi ?? -d * .12, fz = d / 2, bd = zi + d / 2, od = fz - zi, col = o.col || W, fr = .11;
  b.box(w, .24, d, 0, .12, 0, D, 'paint', .04);
  b.box(w, h - .24, bd, 0, .24 + (h - .24) / 2, -d / 2 + bd / 2, col, 'paint', .09);
  b.box(w - .24, h - .6, .06, 0, h / 2 + .05, zi + .02, o.back || 0x39454b, o.lit ? 'glow' : 'paint', .01);
  if (o.lit) b.box(w - .2, .02, od - .1, 0, .36, zi + od / 2, o.lit, 'glow', .004);
  b.box(w - .06, .1, od, 0, .29, zi + od / 2, 0x56636a, 'metal', .02);
  for (const s of [-1, 1]) {
    b.box(fr, h - .24, fr, s * (w / 2 - fr / 2), h / 2 + .12, fz - fr / 2, col, 'paint', .03);
    b.box(fr, .13, od, s * (w / 2 - fr / 2), h - .065, zi + od / 2, col, 'paint', .03);
    b.box(.03, h - .5, od - .1, s * (w / 2 - .05), h / 2 + .1, zi + od / 2, 0xbfe0ea, 'glass', .005);
  }
  b.box(w, .13, fr, 0, h - .065, fz - fr / 2, col, 'paint', .03); b.box(w, .5, .07, 0, .5, fz - .04, col, 'paint', .03);
  b.box(w, .07, .02, 0, .7, fz + .005, acc, 'paint', .004);
  b.box(w - .3, h - .95, .025, 0, .8 + (h - .95) / 2, fz - .05, 0xc6e6f0, 'glass', .004); b.box(w - .3, .025, od - .16, 0, h - .05, zi + od / 2, 0xc6e6f0, 'glass', .004);
  // รายละเอียดด้านหลังและหลังคา
  b.box(w * .5, .22, bd * .55, -w * .14, h + .11, -d / 2 + bd * .5, G, 'paint', .05); b.cyl(.2, .2, .34, w * .3, h + .17, -d / 2 + bd * .5, ST, 'metal', 14);
  for (let i = 0; i < 5; i++) b.box(w * .13, h * .5, .03, -w * .36 + i * w * .18, h * .5, -d / 2 - .005, W2, 'paint', .01);
}
function ports(b, x, z, n = 2) {
  for (let i = 0; i < n; i++) { const px = x + (i - (n - 1) / 2) * .95; b.box(.82, .72, .55, px, .36, z + .28, W2, 'paint', .05); b.box(.7, .06, .5, px, .75, z + .3, D, 'paint', .02); b.box(.5, .02, .05, px, .73, z + .57, 0x3fd08a, 'glow', .004); }
}
function screen(b, x, y, z, rx = -.25) { b.push(x, y, z, rx); b.box(.62, .44, .05, 0, 0, 0, DK, 'paint', .02); b.quad(.54, .36, 0, 0, .028, 0x1c5f74, 'glow'); for (let i = 0; i < 4; i++) b.quad(.06, .06 + (i * 37 % 5) * .035, -.18 + i * .1, -.08 + (i * 37 % 5) * .017, .031, 0x7fe3ff, 'glow'); b.quad(.44, .02, 0, .12, .031, 0xffc24a, 'glow'); b.pop(); }
function person(b, x, z) { }

const S = {
  arc(b) {
    b.box(6, .3, 4.4, 0, .15, 0, 0x4a4d4e, 'paint', .05); b.cyl(1.55, 1.35, 1.7, -.5, 1.25, 0, 0x5d4a40, 'paint', 26); b.cyl(1.62, 1.62, .2, -.5, 2.05, 0, 0x7a7d7e, 'metal', 26); b.ring(1.5, .11, -.5, 2.16, 0, 0x3c3f40, 'metal'); b.cyl(1.38, 1.38, .02, -.5, 2.1, 0, 0xff7a20, 'glow', 26);
    for (let i = 0; i < 8; i++) { const a = i * PI / 4; b.box(.1, 1.5, .16, -.5 + Math.cos(a) * 1.5, 1.2, Math.sin(a) * 1.5, 0x3a3d3f, 'metal', .02, 0, -a); }
    for (const x of [-2.55, 1.55]) { b.box(.26, 4.6, .26, x, 2.5, -1.5, 0xd9a21c, 'paint', .04); b.box(.26, 4.6, .26, x, 2.5, 1.5 - 3 * .0, 0xd9a21c, 'paint', .04); } b.box(4.5, .3, .34, -.5, 4.75, -1.5, 0xd9a21c, 'paint', .04); b.box(4.5, .3, .34, -.5, 4.75, 1.5, 0xd9a21c, 'paint', .04); b.box(.4, .26, 3.3, -.5, 4.72, 0, 0x4c5052, 'metal', .04);
    b.box(.9, .16, .5, 1.2, 1.15, .55, 0x3a3d3f, 'paint', .03, 0, 0, -.22); b.box(.8, .05, .22, 1.22, 1.24, .55, 0xff8a28, 'glow', .01, 0, 0, -.22);
    b.cyl(.55, .42, .75, 1.95, .72, .55, 0x50555a, 'metal', 18); b.cyl(.48, .48, .02, 1.95, 1.08, .55, 0xffa040, 'glow', 18);
    b.box(1.1, 1.5, 1.1, 2.3, 1.05, -1.35, 0x8b9498, 'paint', .06); for (let i = 0; i < 3; i++) b.cyl(.09, .13, .55, 2.0 + i * .3, 2.05, -1.35, 0x8a4a32, 'paint', 8);
    b.pipe([[-.5, 4.9, -1.5], [-.5, 5.4, -1.9], [-2.4, 5.4, -1.9], [-2.4, 4.4, -2.1]], .24, 0x9aa2a5); screen(b, 2.4, 1.5, 1.6);
  },
  siemens(b) {
    b.box(5.4, .3, 4, 0, .15, 0, 0x4a5154, 'paint', .05);
    for (const x of [-1.35, 1.35]) { b.cyl(1.14, 1.18, .34, x, .47, .2, 0x7d868a, 'metal', 26); for (let i = 0; i < 12; i++) { const a = i * PI / 6; b.cyl(.05, .05, .12, x + Math.cos(a) * 1.06, .68, .2 + Math.sin(a) * 1.06, 0x3a4144, 'metal', 6); }
      b.cyl(1, 1, 2.5, x, 1.9, .2, 0xbfd9e2, 'glass', 26); b.ring(1.01, .06, x, 3.15, .2, ST); b.ring(1.01, .05, x, 1.9, .2, ST); b.dome(1.02, x, 3.15, .2, 0xb9c3c7, 'metal'); b.cyl(.14, .14, .5, x, 4.3, .2, ST, 'metal', 10);
      for (const s of [-1, 1]) b.box(.12, 2.6, .12, x + s * 1.02, 1.95, .2, ST, 'metal', .03); b.pipe([[x, 4.5, .2], [x, 4.75, -.3], [x, 4.75, -1.4], [x, 1, -1.6]], .1, x < 0 ? 0xd9a21c : 0x4aa3a0, 'paint'); }
    b.cyl(.5, .5, 2.8, -1.9, 1.7, -1.4, 0xe8ecec, 'paint', 18); b.dome(.5, -1.9, 3.1, -1.4, 0xe8ecec, 'paint'); b.cyl(.5, .5, 2.8, 0, 1.7, -1.4, 0xe8ecec, 'paint', 18); b.dome(.5, 0, 3.1, -1.4, 0xe8ecec, 'paint'); b.box(1.1, 1.7, .9, 1.9, 1.15, -1.4, 0x87a0a6, 'paint', .06); screen(b, 0, 1.2, 1.7);
  },
  cz(b) {
    b.box(3.8, .4, 3.8, 0, .2, 0, 0x4a5154, 'paint', .05); b.cyl(1.25, 1.3, .5, 0, .65, 0, 0x8b969a, 'metal', 28);
    b.cyl(1.2, 1.2, 1.5, 0, 1.65, 0, 0xc4e2ea, 'glass', 28); for (const a of [.6, 2.54, 3.7, 5.7]) b.box(.16, 1.5, .1, Math.cos(a) * 1.2, 1.65, -Math.sin(a) * 1.2, ST, 'metal', .02, 0, a + PI / 2);
    b.ring(1.21, .08, 0, 2.42, 0, ST); b.cyl(.55, 1.2, .55, 0, 2.7, -.02, 0xb4bfc4, 'metal', 28); b.cyl(.52, .52, 2.7, 0, 4.3, 0, 0xc4e2ea, 'glass', 24); for (const s of [-1, 1]) b.box(.1, 2.7, .1, s * .5, 4.3, -.2, ST, 'metal', .02); b.ring(.53, .05, 0, 3.0, 0, ST); b.ring(.53, .05, 0, 5.6, 0, ST);
    b.box(.95, .7, .95, 0, 6.05, 0, W, 'paint', .08); b.cyl(.22, .22, .3, 0, 6.5, 0, 0xffb15c, 'paint', 14); b.box(.5, 6.2, .55, 0, 3.3, -1.35, W, 'paint', .06); b.box(.5, .35, 1.2, 0, 6.05, -.85, W, 'paint', .05); b.box(1, 1.8, .9, -1.35, 1.3, -1.3, W, 'paint', .07); b.box(.9, 1.5, .8, 1.4, 1.15, -1.3, W2, 'paint', .07); screen(b, 1.35, 1.35, 1.35); b.box(.12, .8, .12, 1.35, .75, 1.3, G, 'metal', .02);
    b.pipe([[-1.3, 2.1, -1.3], [-1.3, 2.6, -1], [-.9, 2.3, -.6]], .08, 0x4aa3a0, 'paint');
  },
  saw(b) {
    cabinet(b, 3.2, 2.7, 3.4, 0x8fb7c9); const o = b; for (const [x, y] of [[-.75, 1.05], [.75, 1.05]]) b.cyl(.24, .24, 1.3, x, y, .75, 0x6f7b80, 'metal', 18, PI / 2);
    for (let i = 0; i < 22; i++) b.box(1.5, .012, .012, 0, 1.29, .18 + i * .052, 0xd8e2e6, 'metal', .003);
    b.push(2, 0, 0); b.box(.8, .9, 3, 0, .45, 0, W, 'paint', .06); b.cyl(.36, .36, .1, 0, .95, .8, 0x39454b, 'paint', 22); for (let i = 0; i < 2; i++) b.cyl(.36, .36, .1, 0, .95, -.1 - i * .9, 0x3d5a66, 'paint', 22); b.pop(); b.push(-1.9, 0, 0); b.box(.7, 1.5, 2.6, 0, .75, -.1, W2, 'paint', .06); b.pop(); screen(b, -1.9, 1.75, 1);
  },
  track(b) {
    cabinet(b, 4.8, 2.7, 3.6, MACH.track.accent, { back: 0x5b4a2a }); for (const x of [-1.5, 0, 1.5]) { b.cyl(.56, .44, .34, x, .95, .75, 0xd5dbdd, 'metal', 24); b.cyl(.5, .5, .02, x, 1.09, .75, 0x4c4638, 'paint', 24); b.box(.4, .45, .4, x, .55, .75, 0x808b90, 'metal', .04); }
    for (let i = 0; i < 5; i++) b.box(.3, .5, .2, -1.6 + i * .8, 2.05, -.2, 0xb9761a, 'paint', .04); ports(b, 0, 1.8, 3); screen(b, 1.95, 1.5, 1.86, 0);
  },
  duv(b, acc, wet) {
    cabinet(b, 5.8, 3.4, 4.2, acc, { back: 0x14294a, lit: 0x0e1d36 });
    b.box(1.5, .7, .9, -1.95, 1.1, .7, 0xc9d1d6, 'paint', .07); b.box(1.2, .03, .6, -1.95, 1.47, .7, acc, 'paint', .01);            // กล่องเลเซอร์
    b.pipe([[-1.95, 1.4, .7], [-1.95, 2.55, .7], [-1.6, 2.85, .7], [-.3, 2.85, .7]], .13, 0x9fb0b8); b.cyl(.22, .3, .4, .45, 2.86, .7, 0x8c979c, 'metal', 18); b.box(.8, .3, .7, 0, 2.88, .7, 0x7d888e, 'metal', .05);
    b.box(1.9, .1, 1, .45, 2.42, .7, 0x6a767c, 'metal', .02);                                                                           // แท่นแผ่นลาย
    b.cyl(.34, .4, .28, .45, 2.12, .7, 0xe6eaeb, 'metal', 26); b.cyl(.46, .46, .4, .45, 1.8, .7, 0xcfd6da, 'metal', 26); b.cyl(.38, .24, .34, .45, 1.43, .7, 0xe6eaeb, 'metal', 26); b.ring(.47, .035, .45, 1.96, .7, acc, 'paint'); b.ring(.47, .035, .45, 1.64, .7, acc, 'paint');
    b.box(2.9, .16, 1.5, .75, .72, .8, 0x59656b, 'metal', .03); for (const x of [-.6, 2.1]) b.box(.12, .22, 1.5, x, .85, .8, 0x444e53, 'metal', .02);
    b.box(.5, 2.2, .5, 2.45, 1.6, .1, 0xaab4b7, 'paint', .05); if (wet) { b.pipe([[2.3, 2.2, .5], [1.6, 1.3, .7], [.75, 1.2, .7]], .05, 0x43b6ff, 'paint'); b.cyl(.3, .33, .5, 2.1, 2.55, .7, 0x3d9fe0, 'paint', 16); }
    ports(b, -1.4, 2.1); screen(b, 2.3, 1.6, 2.16, 0);
  },
  krf(b) { S.duv(b, MACH.krf.accent, 0); }, arfi(b) { S.duv(b, MACH.arfi.accent, 1); },
  euvBase(b, w, h, d, acc, big) {
    const k = big ? 1.1 : 1; cabinet(b, w, h, d, acc, { back: 0x1b1540, lit: 0x120e2c, zi: -.35 });
    b.box(w * .4, .42, d * .3, -w * .24, h + .21, -d * .28, G, 'paint', .06); for (let i = 0; i < 4; i++) b.cyl(.17, .17, .5, w * .08 + i * .5, h + .25, -d * .3, ST, 'metal', 14);
    b.box(.14, h - .3, d * .52, -w * .115, h / 2 + .1, d * .2, 0x8f9aa0, 'metal', .03);                                                // ผนังแยก source/scanner
    b.add(b.hole ||= null || holeRing(), 'metal', acc, -w * .115, 2.55 * k, .95, 0, PI / 2, 0);
    // แชมเบอร์ของแหล่งกำเนิดแสง + กระจกรวมแสง
    b.push(-w * .345, 1.75 * k, .95, 0, 0, -PI / 2 + .36); b.add(dish(1.02 * k), 'mirror', 0xffffff, 0, -1.12 * k, 0); b.ring(.98 * k, .07, 0, -.5 * k, 0, ST); b.cyl(.16, .16, .8, 0, -1.45 * k, 0, 0x7e8a90, 'metal', 14); b.pop();
    b.cyl(.15, .2, .5, -w * .345, h - .55, .95, 0xb9c3cc, 'metal', 14); b.cyl(.05, .1, .2, -w * .345, h - .88, .95, 0x7d8890, 'metal', 10); b.cyl(.2, .16, .35, -w * .345, .52, .95, 0x5f6b72, 'metal', 14); // หัวหยดดีบุก + ตัวรับ
    b.box(1, .5, .7, -w * .44, .65, .95, 0xa8412c, 'paint', .06);
    // กระจกในสแกนเนอร์
    for (const [x, y, r, s] of mirrors(w, k)) { b.push(x, y, .95, 0, 0, r); b.cyl(s, s * .92, .13, 0, -.065, 0, 0xe9ecff, 'mirror', 26); b.cyl(s * .8, s * .6, .2, 0, -.22, 0, 0x5b6470, 'metal', 20); b.pop(); }
    b.box(1.9 * k, .12, .9, w * .3, 3.72 * k, .95, 0x6a767c, 'metal', .03); b.box(2.6 * k, .14, 1.4, w * .3, .66, .95, 0x59656b, 'metal', .03);
    for (let i = 0; i < 3; i++) b.pipe([[-w * .46, .4 + i * .28, d / 2 + .02], [-w * .46, .4 + i * .28, d / 2 + .32], [-w * .46 - .3, .4 + i * .28, d / 2 + .32], [-w * .46 - .3, .4 + i * .28, -d / 2]], .08, [0xd9a21c, 0x4aa3a0, 0xb9c3cc][i], 'paint');
    ports(b, w * .22, d / 2, 3); screen(b, w * .43, 1.6, d / 2 + .07, 0);
  },
  euv(b) { S.euvBase(b, 10.6, 4.2, 4.6, MACH.euv.accent, 0); }, hina(b) { S.euvBase(b, 11.6, 4.6, 4.8, MACH.hina.accent, 1); },
  cluster(b, acc) {
    b.box(5.4, .3, 4.4, 0, .15, 0, D, 'paint', .04); b.cyl(1.1, 1.15, .9, 0, .75, -.1, W2, 'paint', 6); b.cyl(1.0, 1.0, .06, 0, 1.23, -.1, 0xbfe0ea, 'glass', 6); b.cyl(.95, .95, .02, 0, 1.05, -.1, 0x39454b, 'metal', 6);
    for (const [x, z] of CH) { b.cyl(.82, .86, .85, x, .73, z, W, 'paint', 26); b.cyl(.7, .7, .03, x, 1.17, z, 0x2a3034, 'paint', 26); b.ring(.72, .07, x, 1.2, z, ST); b.cyl(.66, .7, .5, x, 1.5, z, 0xc8e4ec, 'glass', 26); b.cyl(.6, .7, .22, x, 1.86, z, 0xb7c1c6, 'metal', 26); b.cyl(.2, .2, .5, x, 2.2, z, acc, 'paint', 14); b.box(.5, .3, .5, x, 2.5, z, W, 'paint', .05); b.pipe([[x, 2.6, z], [x, 2.9, z], [x * .9, 2.9, -2], [x * .9, .8, -2.05]], .06, acc, 'paint'); }
    b.box(3.4, 2.5, .95, 0, 1.4, 1.62, W, 'paint', .08); b.box(3, .9, .02, 0, 1.95, 2.14, 0xbfe0ea, 'glass', .004); b.box(2.9, .85, .02, 0, 1.95, 2.11, 0x34444b, 'paint', .004); b.box(3.4, .07, .02, 0, 1.35, 2.105, acc, 'paint', .004); ports(b, 0, 2.05, 3); screen(b, 2.1, 1.35, 1.8, -.1); b.box(.12, 1, .12, 2.1, .7, 1.75, G, 'metal', .02);
    b.box(1.2, 2.6, .5, -1.9 + 1.9, 1.6, -1.95, W2, 'paint', .06);
  },
  dep(b) { S.cluster(b, MACH.dep.accent); }, etch(b) { S.cluster(b, MACH.etch.accent); },
  implant(b) {
    b.box(6.2, .3, 4, 0, .15, 0, D, 'paint', .04); b.box(1.5, 1.9, 1.7, -2.25, 1.25, -.9, W, 'paint', .08); b.box(1.2, 1, .03, -2.25, 1.5, -.03, 0x2c4d58, 'paint', .01);
    b.cyl(.3, .3, 1.2, -1.15, 1.2, -.9, ST, 'metal', 18, 0, 0, PI / 2); for (let i = 0; i < 4; i++) b.ring(.36, .05, -1.55 + i * .28, 1.2, -.9, 0xc0603a, 'paint', 0, PI / 2);
    b.push(-.4, 1.2, .1); b.add(arcTube(), 'glass', 0xc8f0fa, 0, 0, 0); b.pop(); for (const y of [.72, 1.68]) b.add(arcPlate(), 'paint', 0x2c6f86, -.4, y, .1);
    for (let i = 0; i < 4; i++) b.ring(.3, .045, .6, 1.2, .35 + i * .22, ST, 'metal', 0); b.box(2.6, 2.3, 1.9, 1.75, 1.45, .9, W, 'paint', .09); b.box(1.9, 1.05, .03, 1.75, 1.75, 1.86, 0x2a3a42, 'paint', .01); b.box(1.8, .95, .03, 1.75, 1.75, 1.88, 0xbfe0ea, 'glass', .004); b.box(2.6, .07, .02, 1.75, 1.05, 1.86, MACH.implant.accent, 'paint', .004);
    b.box(1.6, 1.5, 1.4, 1.6, 1.05, -1.2, W2, 'paint', .07); b.box(.9, .7, .8, -2.3, .65, 1.1, 0x8b9498, 'paint', .05); b.cyl(.2, .2, 1, -2.3, 1.5, 1.1, 0xc0603a, 'paint', 14); b.cyl(.2, .2, 1, -1.75, 1.2, 1.4, 0x3c8f6a, 'paint', 14); ports(b, 1.75, 1.9, 2);
  },
  metal(b) {
    b.box(5.4, .3, 4, 0, .15, 0, D, 'paint', .04); b.box(2.5, 2.4, 1.4, -1.4, 1.35, -1.2, W, 'paint', .08); b.box(2.5, 2.4, 1.4, 1.4, 1.35, -1.2, W, 'paint', .08); b.box(5.3, .07, .03, 0, 2.2, -.49, CU, 'paint', .004);
    for (const x of [-2, -.8]) { b.cyl(.52, .52, .8, x, .7, .5, 0x9aa5aa, 'metal', 24); b.cyl(.46, .46, .02, x, 1.06, .5, 0x2a7fb8, 'glow', 24); b.ring(.5, .05, x, 1.1, .5, CU, 'metal'); b.box(.1, 1.2, .1, x, 1.9, -.45, G, 'metal', .02); b.box(.1, .1, 1, x, 2.4, .02, G, 'metal', .02); }
    b.cyl(.98, 1.02, .55, 1.35, .58, .45, 0x8b969b, 'metal', 30); b.box(.3, 1.5, .3, 2.45, 1.05, -.3, W, 'paint', .05); b.box(1.2, .2, .26, 1.95, 1.75, -.1, W, 'paint', .05, 0, -.5); ports(b, -1.4, 1.85, 2); b.box(5.4, .5, .1, 0, .5, 1.9, W, 'paint', .03); screen(b, 2.3, 1.1, 1.8);
  },
  metro(b) { cabinet(b, 4, 2.7, 3.4, MACH.metro.accent, { back: 0x1f3a30 }); b.box(2.6, .5, 1.3, 0, .8, .75, 0x34383b, 'paint', .04); b.box(.3, 1.3, .3, -1.1, 1.6, .3, 0x34383b, 'paint', .03); b.box(1.5, .3, .35, -.5, 2.15, .55, 0x34383b, 'paint', .03); b.cyl(.2, .14, .55, 0, 1.85, .7, W, 'paint', 18); b.cyl(.09, .05, .14, 0, 1.52, .7, ST, 'metal', 14); ports(b, -.8, 1.7, 2); screen(b, 1.35, 1.6, 1.75, 0); },
  pack(b) {
    b.box(5.8, .85, 3, 0, .43, -.2, W, 'paint', .06); b.box(5.8, .06, 3.02, 0, .88, -.2, 0x49555a, 'metal', .02); b.cyl(.62, .62, .06, -2, .94, .1, D, 'paint', 26); b.box(.2, 1.4, .2, -2, 1.5, -1.2, W, 'paint', .04); b.box(.24, .24, 1.3, -2, 2.1, -.6, W, 'paint', .04); b.cyl(.13, .13, .3, -2, 1.85, .05, ST, 'metal', 14);
    b.box(3.5, .1, .7, .95, .96, .45, 0x23282b, 'paint', .02); for (const z of [.07, .83]) b.box(3.5, .16, .05, .95, 1, z, ST, 'metal', .01); b.box(3.4, .12, .16, .9, 2.3, -.9, W, 'paint', .03); for (const x of [-.75, 2.55]) b.box(.16, 1.4, .16, x, 1.6, -.9, W, 'paint', .03);
    b.box(1.1, 1.3, 1, 2.2, 1.5, -1.1, W2, 'paint', .06); for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) b.box(.55, .42, .5, 1.1 + i * .62, .21 + j * .43, 1.62, 0xc99a5e, 'paint', .02); ports(b, -1.9, 1.35, 1); screen(b, 1, 1.6, -1.2, 0);
  },
};
const CH = [[-1.75, .55], [-1.35, -1.25], [1.35, -1.25], [1.75, .55]];
import * as T from 'three';
const holeRing = () => new T.TorusGeometry(.3, .07, 10, 28);
const dish = r => { const g = new T.SphereGeometry(r * 1.25, 30, 9, 0, PI * 2, PI - .95, .82); const i = g.index.array; const n = Array.from(i); for (let k = 0; k < i.length; k += 3) n.push(i[k], i[k + 2], i[k + 1]); g.setIndex(n); g.translate(0, r * 1.25, 0); return g; };
const arcTube = () => { const g = new T.TorusGeometry(1, .22, 10, 18, PI / 2); g.rotateX(PI / 2); g.rotateY(PI / 2); return g; };
const arcPlate = () => { const g = new T.CylinderGeometry(1.4, 1.4, .16, 14, 1, false, PI * .0 + PI / 2, PI / 2); return g; };
// ตำแหน่งกระจกในตัวสแกนเนอร์: x, y, มุมเอียง, รัศมี
export const mirrors = (w, k) => [[w * .02, 1.35 * k, -.55, .42 * k], [w * .13, 3.0 * k, PI - .45, .36 * k], [w * .22, 1.95 * k, -.32, .34 * k], [w * .385, 2.75 * k, PI + .5, .38 * k], [w * .4, 1.5 * k, .35, .46 * k], [w * .23, 2.55 * k, PI - .18, .3 * k]];

const tpl = {};
export function template(type) { if (!tpl[type]) { const b = new Builder(); S[type](b); tpl[type] = b.build(); } return tpl[type]; }

// ---------- ส่วนเคลื่อนไหว ----------
const ss = (a, b, x) => { x = Math.min(1, Math.max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
export function live(type, dyn, X, Z) {
  const hs = [], mk = (g, m, c, o) => { const h = dyn.make(g, m, c, o); h.x += X; h.z += Z; hs.push(h); return h; }; let f;
  const flare = (c, x, y, z, s, i = 1) => mk('flare', 'halo', c, { x, y, z, sx: s, sy: s, i });
  if (type === 'arc') {
    const el = [0, 1, 2].map(i => mk('cyl', 'paint', 0x2b2b2d, { x: -.5 + Math.cos(i * 2.09) * .62, y: 3.1, z: Math.sin(i * 2.09) * .62, sx: .22, sy: 2.4, sz: .22 })), g = flare(0xff6a14, -.5, 2.4, 0, 6), g2 = flare(0xffd090, -.5, 2.2, 0, 2.4), g3 = flare(0xff8020, 1.95, 1.15, .55, 1.6);
    const sp = Array.from({ length: 10 }, (_, i) => ({ h: flare(0xffc060, 0, 0, 0, .16, 2), p: i / 10, a: i * 2.4 }));
    f = (t, dt, run) => { el.forEach((e, i) => e.y = 3.15 + Math.sin(t * 1.7 + i * 2) * .12 - run * .25); const k = run * (.75 + Math.random() * .4) + (1 - run) * .16; g.i = k * .8; g2.i = k; g3.i = run * .7 + .1; for (const s of sp) { s.p += dt * 1.1; if (s.p > 1) { s.p = 0; s.a = Math.random() * 6.3; } s.h.on = run > .3; const r = .3 + s.p * 1.5; s.h.x = X - .5 + Math.cos(s.a) * r; s.h.z = Z + Math.sin(s.a) * r; s.h.y = 2.2 + s.p * 3 - s.p * s.p * 2.7; s.h.i = 2 * (1 - s.p); } };
  } else if (type === 'siemens') {
    const rods = []; for (const x of [-1.35, 1.35]) { for (const a of [0, 1.05, 2.1]) for (const s of [-1, 1]) rods.push(mk('cyl', 'hot', 0xffffff, { x: x + Math.cos(a) * .5 * s, y: 1.7, z: .2 + Math.sin(a) * .5 * s, sy: 2.1, sx: .1, sz: .1 })); }
    const g = [-1.35, 1.35].map(x => flare(0xff7a2a, x, 1.8, .2, 4.4)); f = (t, dt, run, p) => { const w = .08 + (run ? p : .3) * .26; for (const r of rods) { r.sx = r.sz = w; r.r = .35 + run * 1.5; r.g = .3 + run * .35; r.b = .3 + run * -.12; } g.forEach((h, i) => h.i = run * (.6 + Math.sin(t * 2 + i) * .08)); };
  } else if (type === 'cz') {
    const cru = mk('cyl', 'paint', 0xe8e2d8, { y: 1.15, sx: 1.5, sy: .55, sz: 1.5 }), melt = mk('cyl', 'hot', 0xffffff, { y: 1.43, sx: 1.36, sy: .03, sz: 1.36 }), ing = mk('ingot', 'metal', 0xa9b4bd, { sx: .72, sz: .72 }), cab = mk('cyl', 'metal', 0x888888, { sx: .03, sz: .03 }), g = flare(0xff7a1e, 0, 1.6, 0, 4.2), g2 = flare(0xffb060, 0, 1.45, .4, 1.6);
    f = (t, dt, run, p) => { const L = .25 + p * 2.7; ing.sy = L; ing.y = 1.44 + L / 2; ing.on = run > .02; ing.ry = t * 1.2; const top = 1.44 + L + .2; cab.sy = Math.max(.1, 6 - top); cab.y = (6 + top) / 2; melt.r = .3 + run * 2.2; melt.g = .25 + run * .6; melt.b = .22 - run * .1; cru.ry = -t; g.i = run * .75; g2.i = run * (.7 + Math.sin(t * 3) * .1); };
  } else if (type === 'saw') {
    const ing = mk('ingot', 'metal', 0xa9b4bd, { z: .75, rx: PI / 2, sx: .66, sz: .66, sy: 1.1 }), pads = [.8, -.1, -1].map((z, i) => mk('wafer', 'wafer', 0xffffff, { x: 2, y: 1.02, z, sx: .58, sz: .58, sy: 1 })), st = [0, 1, 2, 3, 4, 5].map(i => mk('wafer', 'wafer', 0xffffff, { x: -.9 + i * .36, y: .62, z: 1.45, sx: .5, sz: .5, rz: PI / 2 }));
    f = (t, dt, run, p) => { ing.on = run > .02; ing.y = 1.75 - p * .42; pads.forEach((w, i) => w.ry = t * run * (3 + i)); st.forEach((w, i) => { w.y = .75; w.on = p * 6 > i || run < .02; }); };
  } else if (type === 'dep' || type === 'etch') {
    const c = type === 'dep' ? 0x35e0c8 : 0xb35cff, c2 = type === 'dep' ? 0xa0fff0 : 0xff8af0, pl = CH.map(([x, z]) => mk('cyl', 'add', c, { x, y: 1.42, z, sx: 1.22, sy: .3, sz: 1.22 })), fl = CH.map(([x, z]) => flare(c, x, 1.5, z, 2.6)), wf = CH.map(([x, z]) => mk('wafer', 'wafer', 0xffffff, { x, y: 1.21, z, sx: .58, sz: .58 })), arm = mk('box', 'metal', 0xdfe6ea, { y: 1.12, sx: .16, sy: .05, sz: 1 }), aw = mk('wafer', 'wafer', 0xffffff, { y: 1.16, sx: .5, sz: .5 });
    f = (t, dt, run) => { pl.forEach((h, i) => { h.i = run * (.35 + .15 * Math.sin(t * 9 + i * 2)); fl[i].i = run * (.55 + .2 * Math.sin(t * 7 + i * 1.7)); wf[i].ry = i; }); const a = Math.round(t * .8) * 1.3 + ss(0, 1, (t * .8 + .5) % 1) * 1.3, r = .35; arm.ry = a; arm.x = X + Math.sin(a) * r; arm.z = Z - .1 + Math.cos(a) * r; aw.x = X + Math.sin(a) * .8; aw.z = Z - .1 + Math.cos(a) * .8; aw.on = run > .2; };
  } else if (type === 'track') {
    const wf = [-1.5, 0, 1.5].map(x => mk('wafer', 'wafer', 0xffffff, { x, y: 1.15, z: .75, sx: .47, sz: .47 })), film = [-1.5, 0, 1.5].map(x => mk('cyl', 'add', 0xff9a10, { x, y: 1.17, z: .75, sy: .01 })), noz = [-1.5, 0, 1.5].map(x => mk('box', 'metal', 0xd8dee2, { x, y: 1.6, z: .5, sx: .06, sy: .06, sz: .7 })), dr = [-1.5, 0, 1.5].map(x => mk('sphere', 'hot', 0xff9a10, { x, z: .75, sx: .08, sy: .12, sz: .08 }));
    f = (t, dt, run) => wf.forEach((w, i) => { const p = (t * .45 + i / 3) % 1, sp = ss(.25, .5, p); w.ry += dt * run * (2 + sp * 26); const s = .1 + ss(.2, .55, p) * .82; film[i].sx = film[i].sz = s; film[i].i = run * (p > .2 ? .55 * (1 - ss(.85, 1, p)) : 0); noz[i].ry = p > .3 && p < .95 ? .9 : 0; dr[i].on = run > .3 && p < .2; dr[i].y = 1.55 - (p * 5) ** 2 * .38; });
  } else if (type === 'krf' || type === 'arfi') {
    const c = type === 'krf' ? 0x7a5cff : 0x4a8cff, wet = type === 'arfi', L = [mk('beam', 'add', c), mk('beam', 'add', c), mk('cone', 'add', c, { x: .45, y: 1.15, z: .7, sx: .3, sy: .26, sz: .3 })], ret = mk('box', 'metal', 0xb9a2e8, { x: .45, y: 2.52, z: .7, sx: .6, sy: .06, sz: .6 }), stg = mk('box', 'paint', 0xdfe5e7, { y: .87, sx: 1.05, sy: .12, sz: 1.05 }), wf = mk('wafer', 'wafer', 0xffffff, { y: .945, sx: .48, sz: .48 }), sp = flare(c, .45, .97, .7, 1.2), sp2 = flare(c, .45, 2.6, .7, 1.4), wat = wet && mk('cyl', 'add', 0x3fc0ff, { x: .45, y: 1.02, z: .7, sx: .42, sy: .12, sz: .42 });
    beam(L[0], X - .1, 2.86, Z + .7, X + .4, 2.86, Z + .7, .12); beam(L[1], X + .45, 2.9, Z + .7, X + .45, 2.3, Z + .7, .2);
    f = (t, dt, run) => { const n = 5, q = t * 2.2, i = Math.floor(q), fr = q - i, at = k => { k = ((k % 25) + 25) % 25; const r = Math.floor(k / n), cx = r % 2 ? n - 1 - k % n : k % n; return [(cx - 2) * .15, (r - 2) * .15]; }, a = at(i), b = at(i + 1), m = ss(.55, 1, fr), ox = a[0] + (b[0] - a[0]) * m, oz = a[1] + (b[1] - a[1]) * m + (fr < .55 ? (fr / .55 - .5) * .12 : 0); stg.x = wf.x = X + .45 + (run ? ox : 0); stg.z = wf.z = Z + .7 + (run ? oz : 0); ret.x = X + .45 + (run ? Math.sin(q * PI) * .25 : 0); const on = run * (fr < .55 ? 1 : .08); L.forEach(h => h.i = on * .9); sp.i = on * .9; sp2.i = on * .5; if (wat) wat.i = .35; };
  } else if (type === 'euv' || type === 'hina') {
    const k = type === 'hina' ? 1.1 : 1, w = MACH[type].size[0], H = MACH[type].size[1], px = X - w * .345, py = 1.75 * k, z = Z + .95, c = type === 'hina' ? 0xff6af0 : 0x9a7bff, ax = Math.cos(.36), ay = Math.sin(.36);
    const drops = Array.from({ length: 7 }, () => mk('sphere', 'hot', 0xdfe8f0, { sx: .1, sy: .1, sz: .1 })), pan = mk('sphere', 'hot', 0xffb070), las = mk('beam', 'add', 0xff3a18), core = flare(0xffffff, 0, 0, 0, 1), halo = flare(c, 0, 0, 0, 1), fill = flare(c, 0, 0, 0, 1); for (const h of [core, halo, fill, pan]) { h.x = px; h.y = py; h.z = z; }
    beam(las, px - ax * 1.9 * k, py - ay * 1.9 * k, z, px, py, z, .07);
    const M = mirrors(w, k).map(m => [X + m[0], m[1]]), IF = [X - w * .115, 2.55 * k], ret = [X + w * .3, 3.6 * k], waf = [X + w * .3, .86], P = [[px, py], IF, M[0], M[1], ret, M[2], M[3], M[4], M[5], waf], B = []; for (let i = 0; i < P.length - 1; i++) B.push(mk('beam', 'add', c));
    P.slice(0, -1).forEach((p, i) => beam(B[i], p[0], p[1], z, P[i + 1][0], P[i + 1][1], z, i === 0 ? .2 : i < 4 ? .13 : .09)); const cones = [-1, 1].map(s => { const h = mk('beam', 'add', c); beam(h, px - ax * .95 * k - ay * s * .6, py - ay * .95 * k + ax * s * .6, z, IF[0], IF[1], z, .07); return h; }), r1 = mk('box', 'mirror', 0xffffff, { y: ret[1] + .06, z: .95, sx: .8, sy: .07, sz: .7 }), stg = mk('box', 'paint', 0xdfe5e7, { y: .77, sx: 1.05, sy: .1, sz: 1 }), wf = mk('wafer', 'wafer', 0xffffff, { y: .83, sx: .48, sz: .48 }), sp = flare(c, 0, 0, 0, 1.3), sr = flare(c, 0, 0, 0, 1.2); sp.x = waf[0]; sp.y = .9; sp.z = z; sr.x = ret[0]; sr.y = ret[1]; sr.z = z; const mf = M.map(m => { const h = flare(c, 0, 0, 0, .9); h.x = m[0]; h.y = m[1]; h.z = z; return h; });
    f = (t, dt, run) => {                                                // ช้ากว่าของจริงหลายหมื่นเท่า เพื่อให้มองทัน
      const ph = (t * 2.6) % 1, top = H - 1.0; drops.forEach((d, i) => { const u = (i + ph) / 4; d.on = run > .1 && u < 1; d.x = px; d.z = z; d.y = top + (py - top) * u; });
      const pre = ph > .0 && ph < .16, fl = Math.exp(-Math.max(0, ph - .16) * 7) * (ph > .16 ? 1 : 0); pan.on = run > .1 && pre; pan.sx = .06; pan.sy = pan.sz = .1 + ph * 2.2; las.i = run * (ph < .05 ? .6 : ph > .12 && ph < .26 ? 1.8 : 0);
      core.sx = core.sy = .5 + fl * 1.5; core.i = run * fl * 2; halo.sx = halo.sy = 1 + fl * 4.2; halo.i = run * (.15 + fl * 1.1); fill.sx = fill.sy = 6; fill.i = run * (.12 + fl * .28);
      const g = run * (.4 + fl * .6); B.forEach((h, i) => h.i = g * (1 - i * .05)); cones.forEach(h => h.i = g * .7); mf.forEach(h => h.i = g * .5); sp.i = g; sr.i = g * .6;
      const q = t * 1.6, ox = Math.sin(q * .37) * .32 * run, oz = Math.sin(q * 1.3) * .25 * run; stg.x = wf.x = waf[0] + ox; stg.z = wf.z = z + oz; r1.x = ret[0] + Math.sin(q * 2.6) * .2 * run; };
  } else if (type === 'implant') {
    const c = 0x45dcff, pts = [[-1.75, -.9], [-.4, -.9]]; for (let i = 1; i <= 6; i++) { const a = i / 6 * PI / 2; pts.push([-.4 + Math.sin(a), .1 - Math.cos(a)]); } pts.push([.6, 1.0], [1.0, 1.0]); const B = []; for (let i = 0; i < pts.length - 1; i++) { const h = mk('beam', 'add', c); beam(h, X + pts[i][0], 1.2, Z + pts[i][1], X + pts[i + 1][0], 1.2, Z + pts[i + 1][1], .1); B.push(h); }
    const dots = Array.from({ length: 6 }, () => flare(0xd0f8ff, 0, 1.2, 0, .5)), src = flare(c, -1.7, 1.2, -.9, 1.6), wh = mk('wafer', 'wafer', 0xffffff, { x: 1.75, y: 1.78, z: 1.93, rx: PI / 2, sx: .45, sz: .45 }), e = flare(c, 1.75, 1.75, 2, 1.8);
    f = (t, dt, run) => { B.forEach((h, i) => h.i = run * (.55 + .25 * Math.sin(t * 14 - i))); src.i = run * .8; e.i = run * (.35 + .15 * Math.sin(t * 5)); wh.quat = null; wh.ry = 0; wh.rz = 0; wh.x = X + 1.75 + Math.sin(t * 1.5) * .3 * run; dots.forEach((d, i) => { const u = ((t * .7 + i / 6) % 1) * (pts.length - 1), n = Math.floor(u), r = u - n, a = pts[n], b = pts[n + 1] || a; d.x = X + a[0] + (b[0] - a[0]) * r; d.z = Z + a[1] + (b[1] - a[1]) * r; d.i = run * .9; }); };
  } else if (type === 'metal') {
    const wf = [-2, -.8].map(x => mk('wafer', 'copper', 0xffffff, { x, z: .5, sx: .4, sz: .4 })), sh = [-2, -.8].map(x => mk('cyl', 'metal', 0xc0c8cc, { x, z: .5, sx: .1, sy: .9, sz: .1 })), pad = mk('cyl', 'paint', 0x47606a, { x: 1.35, y: .9, z: .45, sx: 1.86, sy: .08, sz: 1.86 }), mark = mk('box', 'paint', 0x8fb0ba, { y: .945, sx: .1, sy: .01, sz: .8 }), hd = mk('cyl', 'metal', 0xe0e6e8, { y: 1.12, sx: .74, sy: .26, sz: .74 }), pipe = mk('cyl', 'metal', 0x9aa5aa, { y: 1.5, sx: .14, sy: .6, sz: .14 }), g = [-2, -.8].map(x => flare(0x2aa8ff, x, 1.1, .5, 1.7));
    f = (t, dt, run) => { wf.forEach((w, i) => { const y = 1.25 - .2 * ss(-.3, .3, Math.sin(t * .9 + i * 2)) * run; w.y = y; sh[i].y = y + .48; w.ry = t * 4 * run; }); g.forEach((h, i) => h.i = run * .5); const a = t * 2.4 * run; pad.ry = a; mark.x = X + 1.35 + Math.sin(a) * .5; mark.z = Z + .45 + Math.cos(a) * .5; mark.ry = a; const o = Math.sin(t * 1.3) * .18 * run; hd.x = pipe.x = X + 1.6 + o; hd.z = pipe.z = Z + .35; hd.y = 1.08; };
  } else if (type === 'metro') {
    const wf = mk('wafer', 'wafer', 0xffffff, { y: 1.1, z: .7, sx: .62, sz: .62 }), be = mk('beam', 'add', 0x3dff9a), sp = flare(0x4dffaa, 0, 1.13, .7, .8), ln = mk('box', 'add', 0x3dff9a, { y: 1.13, z: .7, sx: 1.1, sy: .01, sz: .04 });
    f = (t, dt, run) => { const o = Math.sin(t * 2.2) * .42 * run; wf.x = X + o * .5; wf.ry = t * .3 * run; beam(be, X, 1.5, Z + .7, X, 1.12, Z + .7, .06); be.i = run; sp.i = run; ln.i = run * .8; ln.z = Z + .7 + Math.sin(t * 3.1) * .5 * run; };
  } else if (type === 'pack') {
    const wf = mk('wafer', 'wafer', 0xffffff, { x: -2, y: .99, z: .1, sx: .52, sz: .52 }), bl = mk('cyl', 'metal', 0xe8eef0, { x: -2, y: 1.25, sx: .5, sy: .03, sz: .5, rz: PI / 2 }), chips = [0, 1, 2, 3, 4, 5].map(() => mk('box', 'paint', 0x1d2326, { y: 1.05, z: .45, sx: .3, sy: .07, sz: .3 })), tops = chips.map(() => mk('box', 'metal', 0xc8d2d8, { y: 1.1, z: .45, sx: .17, sy: .05, sz: .17 })), arm = mk('box', 'metal', 0xd8dfe3, { y: 1.75, z: -.2, sx: .16, sy: 1, sz: .16 }), hd = mk('box', 'paint', 0xe8c33a, { y: 1.3, z: -.2, sx: .3, sy: .12, sz: .3 }), sp = flare(0xffd27a, -2, 1.02, .1, .9);
    f = (t, dt, run) => { const o = ((t * .6) % 1 - .5) * .9; bl.z = Z + .1 + o * run; sp.z = bl.z; sp.i = run * (.4 + Math.random() * .4); wf.ry = Math.floor(t * .3) * PI / 2; chips.forEach((c, i) => { const u = ((run ? t * .12 : 0) + i / 6) % 1; c.x = tops[i].x = X - .7 + u * 3.3; }); const a = Math.sin(t * 2.4) * run; arm.x = hd.x = X + .2 + a * .8; arm.z = hd.z = Z + .1 + Math.abs(a) * .3; hd.y = 1.28 + Math.abs(Math.cos(t * 2.4)) * .22; arm.y = hd.y + .5; };
  }
  return { hs, f, run: 0, t: Math.random() * 9, free() { hs.forEach(h => dyn.free(h)); } };
}
