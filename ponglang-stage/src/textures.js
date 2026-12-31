// ลวดลายและป้ายทั้งหมดวาดด้วย canvas ไม่ต้องโหลดรูปจากภายนอก
import * as THREE from 'three';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}
function tex(c, rx, ry) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (rx) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); }
  return t;
}
let seed = 7;
export const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export function carpet() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#a9a7a6'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 26000; i++) {
    const v = 135 + rnd() * 70 | 0;
    g.fillStyle = `rgba(${v},${v - 2},${v - 4},.5)`;
    g.fillRect(rnd() * 512, rnd() * 512, 2, 2 + rnd() * 3);
  }
  g.strokeStyle = 'rgba(70,70,75,.13)'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512);
  return tex(c, 26, 26);
}

export function stageFloor() {
  const [c, g] = canvas(512, 512);
  g.fillStyle = '#c3c6d6'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(${rnd() > .5 ? '255,255,255' : '70,75,110'},${rnd() * .1})`;
    g.beginPath(); const x = rnd() * 512, y = rnd() * 512;
    g.moveTo(x, y); g.lineTo(x + rnd() * 120 - 60, y + rnd() * 20 - 10); g.stroke();
  }
  g.strokeStyle = 'rgba(50,55,90,.35)'; g.lineWidth = 2; g.strokeRect(0, 0, 512, 512);
  return tex(c, .4, .4);
}

export function wood(base = '#7a4322', dark = '58,26,10') {
  const [c, g] = canvas(256, 256);
  g.fillStyle = base; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 90; i++) {
    g.strokeStyle = `rgba(${rnd() > .4 ? dark : '225,160,95'},${.08 + rnd() * .22})`;
    g.lineWidth = 1 + rnd() * 3;
    const y = rnd() * 256;
    g.beginPath(); g.moveTo(0, y);
    g.bezierCurveTo(80, y + rnd() * 14 - 7, 170, y + rnd() * 14 - 7, 256, y); g.stroke();
  }
  return tex(c, 1, 1);
}

function blueField(g, w, h) {
  const a = g.createLinearGradient(0, 0, 0, h);
  a.addColorStop(0, '#0b3f9e'); a.addColorStop(.5, '#1668cf'); a.addColorStop(1, '#0a3a94');
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 46; i++) {
    const x = rnd() * w, y = rnd() * h, r = h * (.03 + rnd() * .22);
    const q = g.createRadialGradient(x, y, 0, x, y, r);
    q.addColorStop(0, `rgba(80,170,255,${.05 + rnd() * .2})`); q.addColorStop(1, 'rgba(80,170,255,0)');
    g.fillStyle = q; g.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
  for (let i = 0; i < 420; i++) {
    g.fillStyle = `rgba(225,242,255,${rnd() * .75})`;
    g.beginPath(); g.arc(rnd() * w, rnd() * h, rnd() * h * .0028 + .4, 0, 7); g.fill();
  }
  g.globalCompositeOperation = 'source-over';
}
// ลายขิดอีสาน: ข้าวหลามตัดซ้อน
function khit(g, x, y, w, s, color) {
  g.strokeStyle = color; g.fillStyle = color;
  const n = Math.round(w / s); s = w / n;
  for (let i = 0; i < n; i++) {
    const cx = x + s * (i + .5);
    [.46, .3].forEach(k => {
      g.lineWidth = s * .055; g.beginPath();
      g.moveTo(cx, y - s * k); g.lineTo(cx + s * k, y); g.lineTo(cx, y + s * k); g.lineTo(cx - s * k, y); g.closePath(); g.stroke();
    });
    g.beginPath(); g.moveTo(cx, y - s * .14); g.lineTo(cx + s * .14, y); g.lineTo(cx, y + s * .14); g.lineTo(cx - s * .14, y); g.fill();
    [-1, 1].forEach(d => {
      g.beginPath(); g.moveTo(x + s * i, y + d * s * .46); g.lineTo(x + s * i + s * .17, y + d * s * .46); g.lineTo(x + s * i, y + d * s * .27); g.fill();
      g.beginPath(); g.moveTo(x + s * (i + 1), y + d * s * .46); g.lineTo(x + s * (i + 1) - s * .17, y + d * s * .46); g.lineTo(x + s * (i + 1), y + d * s * .27); g.fill();
    });
  }
}
function text(g, s, x, y, size, o = {}) {
  g.font = `${o.w || 700} ${size}px Kanit`; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  if (o.glow) { g.shadowColor = o.glow; g.shadowBlur = size * .35; }
  if (o.stroke) { g.strokeStyle = o.stroke; g.lineWidth = size * (o.sw || .16); g.strokeText(s, x, y, o.max); }
  g.shadowBlur = 0;
  if (o.gold) {
    const a = g.createLinearGradient(0, y - size, 0, y + size * .2);
    a.addColorStop(0, '#fff9c9'); a.addColorStop(.5, '#ffd84d'); a.addColorStop(1, '#f0a20c');
    g.fillStyle = a;
  } else g.fillStyle = o.fill || '#fff';
  g.fillText(s, x, y, o.max);
}
function flower(g, x, y, r, col = '#fff7da') {
  for (let i = 0; i < 5; i++) {
    g.save(); g.translate(x, y); g.rotate(i * Math.PI * .4);
    g.fillStyle = col; g.beginPath(); g.ellipse(0, -r * .55, r * .34, r * .55, 0, 0, 7); g.fill();
    g.restore();
  }
  g.fillStyle = '#f4b81c'; g.beginPath(); g.arc(x, y, r * .26, 0, 7); g.fill();
}
// ดอกบัวทองลายไทย
function lotus(g, x, y, r) {
  g.save(); g.translate(x, y);
  const petal = (a, l, w, c1, c2) => { g.save(); g.rotate(a); const q = g.createLinearGradient(0, 0, 0, -l); q.addColorStop(0, c1); q.addColorStop(1, c2); g.fillStyle = q; g.strokeStyle = '#fff3b8'; g.lineWidth = r * .018; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(-w, -l * .3, -w * .8, -l * .72, 0, -l); g.bezierCurveTo(w * .8, -l * .72, w, -l * .3, 0, 0); g.fill(); g.stroke(); g.restore(); };
  for (let i = -4; i <= 4; i++) petal(i * .36, r * (1 - Math.abs(i) * .035), r * .26, '#b06a00', '#ffd45a');
  for (let i = -3; i <= 3; i++) petal(i * .33, r * .76, r * .22, '#d98b0a', '#ffe58a');
  for (let i = -2; i <= 2; i++) petal(i * .3, r * .52, r * .17, '#f0a81c', '#fff6c4');
  [-1, 1].forEach(d => { g.strokeStyle = '#ffd45a'; g.lineCap = 'round'; for (let k = 0; k < 3; k++) { g.lineWidth = r * (.06 - k * .014); g.beginPath(); g.moveTo(d * r * .15, r * .06 + k * r * .1); g.bezierCurveTo(d * r * .7, r * (.25 + k * .1), d * r * (1.2 - k * .2), r * .1, d * r * (1.05 - k * .2), -r * .12 + k * r * .1); g.stroke(); } });
  g.restore();
}

export function ledWall() {
  const W = 4096, H = 1536, [c, g] = canvas(W, H);
  blueField(g, W, H);
  // รัศมีหลังชื่อ
  g.save(); g.translate(W / 2, 760); g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 48; i++) { g.rotate(Math.PI / 24); const q = g.createLinearGradient(0, 0, 0, -1500); q.addColorStop(0, 'rgba(120,200,255,.2)'); q.addColorStop(1, 'rgba(120,200,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.lineTo(-46, -1500); g.lineTo(46, -1500); g.fill(); }
  g.restore();
  g.fillStyle = 'rgba(4,32,98,.65)'; g.fillRect(0, 0, W, 170); g.fillRect(0, H - 170, W, 170);
  khit(g, 0, 85, W, 140, 'rgba(255,224,130,.92)'); khit(g, 0, H - 85, W, 140, 'rgba(255,224,130,.92)');
  g.fillStyle = '#f7c93b'; g.fillRect(0, 170, W, 8); g.fillRect(0, H - 178, W, 8);
  lotus(g, 520, 960, 380); lotus(g, W - 520, 960, 380);
  [[230, 420, 60], [360, 330, 40], [830, 1170, 52], [210, 1190, 56]].forEach(([x, y, r]) => { flower(g, x, y, r); flower(g, W - x, y, r); });
  text(g, 'กรมพลศึกษา', W / 2, 350, 110, { w: 500, fill: '#dff0ff' });
  text(g, 'การประกวดดนตรีพื้นบ้าน', W / 2, 550, 184, { stroke: '#062a72', glow: '#49b2ff' });
  text(g, 'วงโปงลาง', W / 2, 965, 440, { gold: 1, stroke: '#062a72', glow: '#7fd0ff', sw: .13 });
  text(g, 'ชิงถ้วยพระราชทานฯ', W / 2, 1215, 176, { stroke: '#062a72', glow: '#49b2ff' });
  return tex(c);
}
export function sideScreen() {
  const W = 1024, H = 1024, [c, g] = canvas(W, H); blueField(g, W, H);
  khit(g, 0, 62, W, 102, 'rgba(255,224,130,.9)'); khit(g, 0, H - 62, W, 102, 'rgba(255,224,130,.9)');
  lotus(g, W / 2, 610, 330); text(g, 'สืบสานวัฒนธรรมอีสาน', W / 2, 850, 84, { gold: 1, stroke: '#062a72' }); return tex(c);
}
// ธุงใยแมงมุม: ข้าวหลามตัดพันไหมหลายสี
export function tung(cols) {
  const [c, g] = canvas(256, 256); g.translate(128, 128);
  for (let i = 0; i < 22; i++) { const r = 118 - i * 5.2; g.fillStyle = cols[(i / 3 | 0) % cols.length]; g.beginPath(); g.moveTo(0, -r); g.lineTo(r, 0); g.lineTo(0, r); g.lineTo(-r, 0); g.fill(); g.strokeStyle = 'rgba(0,0,0,.13)'; g.lineWidth = 1; g.stroke(); }
  g.strokeStyle = '#7a4a1c'; g.lineWidth = 5; g.beginPath(); g.moveTo(-124, 0); g.lineTo(124, 0); g.moveTo(0, -124); g.lineTo(0, 124); g.stroke();
  [[0, -120], [0, 120], [-120, 0], [120, 0]].forEach(([x, y]) => { g.fillStyle = cols[0]; g.beginPath(); g.arc(x, y, 8, 0, 7); g.fill(); });
  return tex(c);
}
export function runner() { // พรมทางเดินลายขิด
  const [c, g] = canvas(512, 512); g.fillStyle = '#123f96'; g.fillRect(0, 0, 512, 512);
  g.save(); g.translate(512, 0); g.rotate(Math.PI / 2); khit(g, 0, 62, 512, 84, '#f4c441'); khit(g, 0, 450, 512, 84, '#f4c441'); khit(g, 0, 256, 512, 170, 'rgba(120,180,255,.35)'); g.restore();
  g.fillStyle = '#f4c441'; g.fillRect(0, 0, 10, 512); g.fillRect(502, 0, 10, 512); return tex(c, 1, 1);
}
export function foldTex() {
  const [c, g] = canvas(8, 128), q = g.createLinearGradient(0, 128, 0, 0);
  q.addColorStop(0, '#b9afa4'); q.addColorStop(.3, '#e8e2da'); q.addColorStop(1, '#ffffff'); g.fillStyle = q; g.fillRect(0, 0, 8, 128); return tex(c);
}
export function star() { // แฉกแสงแบบในรูปถ่ายฮอลล์
  const [c, g] = canvas(256, 256); g.translate(128, 128); g.globalCompositeOperation = 'lighter';
  const q = g.createRadialGradient(0, 0, 0, 0, 0, 90); q.addColorStop(0, 'rgba(255,255,255,.9)'); q.addColorStop(.15, 'rgba(255,240,210,.35)'); q.addColorStop(1, 'rgba(255,240,210,0)'); g.fillStyle = q; g.fillRect(-128, -128, 256, 256);
  for (let i = 0; i < 6; i++) { g.save(); g.rotate(i * Math.PI / 6 + .26); const l = i % 2 ? 80 : 126, a = g.createLinearGradient(-l, 0, l, 0); a.addColorStop(0, 'rgba(255,245,220,0)'); a.addColorStop(.5, 'rgba(255,250,235,.8)'); a.addColorStop(1, 'rgba(255,245,220,0)'); g.fillStyle = a; g.beginPath(); g.moveTo(-l, 0); g.lineTo(0, -2.4); g.lineTo(l, 0); g.lineTo(0, 2.4); g.fill(); g.restore(); }
  return tex(c);
}

export function templeRoof() {
  const W = 2048, H = 512, [c, g] = canvas(W * 2, H * 2); g.scale(2, 2);
  const wing = (cx, w, y, h, tiers) => {
    for (let t = tiers - 1; t >= 0; t--) {
      const ww = w * (1 - t * .23), yy = y - t * h * .52;
      const top = yy - h, sl = h * .5;
      g.beginPath(); g.moveTo(cx - ww / 2, yy);
      g.quadraticCurveTo(cx - ww / 2 + sl * .8, yy - h * .25, cx - ww / 2 + sl, top);
      g.lineTo(cx + ww / 2 - sl, top); g.quadraticCurveTo(cx + ww / 2 - sl * .8, yy - h * .25, cx + ww / 2, yy); g.closePath();
      const a = g.createLinearGradient(0, top, 0, yy); a.addColorStop(0, '#a93b1c'); a.addColorStop(1, '#e0703c');
      g.fillStyle = a; g.fill();
      g.save(); g.clip(); g.strokeStyle = 'rgba(110,28,8,.45)'; g.lineWidth = 2;
      for (let i = top; i < yy; i += 9) { g.beginPath(); g.moveTo(0, i); g.lineTo(W, i); g.stroke(); }
      for (let i = cx - ww / 2; i < cx + ww / 2; i += 12) { g.beginPath(); g.moveTo(i, top); g.lineTo(i, yy); g.stroke(); }
      g.restore();
      g.strokeStyle = '#ffdc7a'; g.lineWidth = 8; g.stroke();
      [-1, 1].forEach(d => { // ช่อฟ้า + หางหงส์
        const x = cx + d * (ww / 2 - sl);
        g.fillStyle = '#ffdc7a'; g.beginPath(); g.moveTo(x - d * 14, top + 4); g.quadraticCurveTo(x + d * 4, top - 20, x + d * 30, top - 62); g.quadraticCurveTo(x + d * 22, top - 14, x + d * 10, top + 8); g.fill();
        const x2 = cx + d * ww / 2;
        g.beginPath(); g.moveTo(x2 - d * 14, yy + 4); g.quadraticCurveTo(x2 + d * 18, yy, x2 + d * 30, yy - 34); g.quadraticCurveTo(x2 + d * 2, yy - 18, x2 - d * 22, yy - 12); g.fill();
      });
    }
  };
  g.fillStyle = '#f3e4d2'; g.fillRect(130, 400, W - 260, 112);
  g.fillStyle = '#cf9a6c';
  for (let x = 170; x < W - 190; x += 74) { g.beginPath(); g.moveTo(x, 512); g.lineTo(x, 440); g.arc(x + 20, 440, 20, Math.PI, 0); g.lineTo(x + 40, 512); g.fill(); }
  wing(430, 760, 402, 120, 2); wing(W - 430, 760, 402, 120, 2); wing(W / 2, 1000, 400, 150, 3);
  return tex(c);
}

// ซุ้มโค้งลายไขว้ (แผงข้าง) และซุ้มกลาง
export function arch(center) {
  const W = 1024, H = center ? 1700 : 1500, [c, g] = canvas(W, H);
  const path = (m) => {
    g.beginPath(); g.moveTo(m, H); g.lineTo(m, W * .36 + m * .5);
    g.bezierCurveTo(m, W * .1 + m, W * .26, m, W / 2, m); g.bezierCurveTo(W * .74, m, W - m, W * .1 + m, W - m, W * .36 + m * .5);
    g.lineTo(W - m, H); g.closePath();
  };
  path(0); g.save(); g.clip(); blueField(g, W, H);
  if (!center) {
    path(74); g.save(); g.clip();
    g.strokeStyle = '#f3f8ff'; g.lineWidth = 15;
    for (let i = -H; i < W + H; i += 128) {
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i + H * .82, H); g.stroke();
      g.beginPath(); g.moveTo(i, 0); g.lineTo(i - H * .82, H); g.stroke();
    }
    g.restore();
    path(74); g.lineWidth = 12; g.strokeStyle = '#f3f8ff'; g.stroke();
  } else {
    lotus(g, W / 2, 1180, 300);
    text(g, 'การประกวดดนตรีพื้นบ้าน', W / 2, 265, 70, { stroke: '#0a3d96', max: 760 });
    text(g, 'วงโปงลาง', W / 2, 480, 200, { gold: 1, stroke: '#0a3d96', max: 860 });
    text(g, 'ชิงถ้วยพระราชทานฯ', W / 2, 610, 90, { stroke: '#0a3d96' });
    flower(g, 130, 740, 60); flower(g, 215, 775, 40); flower(g, 890, 745, 56);
    khit(g, 0, H - 90, W, 114, 'rgba(225,240,255,.75)');
  }
  path(6); g.lineWidth = 16; g.strokeStyle = '#cfe5ff'; g.stroke();
  g.restore();
  return tex(c);
}

export function skirt() { // ผ้าระบายหน้าเวที ฟ้า-ขาว
  const [c, g] = canvas(512, 256);
  for (let x = 0; x < 512; x++) { g.fillStyle = `hsl(208,88%,${43 + 11 * Math.sin(x * Math.PI / 16)}%)`; g.fillRect(x, 0, 1, 256); }
  for (let k = 0; k < 8; k++) {
    g.beginPath(); const d = 128 - k * 15;
    g.moveTo(0, 0); g.quadraticCurveTo(256, d * 2, 512, 0); g.closePath();
    g.fillStyle = k % 2 ? '#dfe9f6' : '#fff'; g.fill();
  }
  [0, 512].forEach(x => { for (let k = 5; k >= 0; k--) { g.fillStyle = k % 2 ? '#1d78d6' : '#3f9cf2'; g.beginPath(); g.ellipse(x, 24, 11 + k * 7, 9 + k * 4, 0, 0, 7); g.fill(); } g.fillStyle = '#2b86e2'; g.beginPath(); g.moveTo(x, 20); g.lineTo(x - 34, 180); g.lineTo(x + 34, 180); g.fill(); });
  g.fillStyle = '#f7c93b'; g.fillRect(0, 0, 512, 8);
  return tex(c, 1, 1);
}

export function banner(title, sub, a = '#b0162e', b = '#1450b8') {
  const W = 1024, H = 320, [c, g] = canvas(W, H);
  const l = g.createLinearGradient(0, 0, W, 0); l.addColorStop(0, a); l.addColorStop(.5, '#5a2c86'); l.addColorStop(1, b);
  g.fillStyle = l; g.fillRect(0, 0, W, H); khit(g, 0, 32, W, 54, 'rgba(255,225,140,.8)'); khit(g, 0, H - 32, W, 54, 'rgba(255,225,140,.8)');
  text(g, title, W / 2, 178, 96, { gold: 1, stroke: '#20104a' }); text(g, sub, W / 2, 238, 42, { w: 500 });
  return tex(c);
}
export function flagTex(cols) {
  const [c, g] = canvas(64, 60); let y = 0; const tot = cols.reduce((a, b) => a + b[1], 0);
  cols.forEach(([col, h]) => { const hh = h / tot * 60; g.fillStyle = col; g.fillRect(0, y, 64, hh + 1); y += hh; });
  return tex(c);
}
export function glow() {
  const [c, g] = canvas(128, 128), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.12, 'rgba(255,255,255,.75)'); q.addColorStop(.35, 'rgba(255,255,255,.18)'); q.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = q; g.fillRect(0, 0, 128, 128); return tex(c);
}
export function leafTex() {
  const [c, g] = canvas(256, 256); g.translate(128, 250);
  g.strokeStyle = '#2f7a35'; g.lineWidth = 7; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -60); g.stroke();
  const sh = () => { g.beginPath(); g.moveTo(0, -20); g.bezierCurveTo(-125, -60, -100, -190, 0, -245); g.bezierCurveTo(100, -190, 125, -60, 0, -20); };
  sh(); g.fillStyle = '#2f8a3c'; g.fill(); g.clip();
  for (let i = 0; i < 6; i++) [-1, 1].forEach(d => { g.fillStyle = i % 2 ? '#dcecb0' : '#8fc56a'; g.beginPath(); g.ellipse(d * 34, -60 - i * 28, 30, 6, d * -.6, 0, 7); g.fill(); });
  g.strokeStyle = '#e4f2be'; g.lineWidth = 4; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -240); g.stroke();
  return tex(c);
}
