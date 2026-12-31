// พื้นผิวทั้งหมดวาดด้วยโค้ด ไม่มีไฟล์ภาพภายนอก
import * as T from 'three';
export function cv(w, h, f) { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); return c; }
export function tex(c, o = {}) { const t = new T.CanvasTexture(c); t.colorSpace = o.data ? T.NoColorSpace : T.SRGBColorSpace; if (o.rep) { t.wrapS = t.wrapT = T.RepeatWrapping; } t.anisotropy = o.an || 4; return t; }
const R = (() => { let s = 12345; return () => (s = s * 16807 % 2147483647) / 2147483647; })();

export const cleanFloor = () => tex(cv(256, 256, (g, w) => {
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) {
    const x = i * 128, y = j * 128, v = 171 + R() * 3; g.fillStyle = `rgb(${v},${v + 11},${v + 15})`; g.fillRect(x, y, 128, 128);
    g.fillStyle = 'rgba(52,70,78,.42)'; for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) { g.beginPath(); g.arc(x + 19 + a * 15, y + 19 + b * 15, 2.6, 0, 7); g.fill(); }
    g.strokeStyle = 'rgba(90,108,114,.6)'; g.lineWidth = 2; g.strokeRect(x + 1, y + 1, 126, 126); g.strokeStyle = 'rgba(255,255,255,.45)'; g.lineWidth = 1; g.strokeRect(x + 3, y + 3, 122, 122);
  }
}), { rep: 1, an: 8 });
export const concrete = () => tex(cv(512, 512, (g, w) => {
  g.fillStyle = '#8f8e89'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 2600; i++) { const v = R() < .5 ? 0 : 255; g.fillStyle = `rgba(${v},${v},${v},${R() * .045})`; const r = 2 + R() * 26; g.beginPath(); g.ellipse(R() * w, R() * w, r, r * (.3 + R()), R() * 3, 0, 7); g.fill(); }
  g.strokeStyle = 'rgba(40,40,38,.5)'; g.lineWidth = 3; g.strokeRect(0, 0, w, w); g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, w); g.moveTo(0, w / 2); g.lineTo(w, w / 2); g.lineWidth = 1.5; g.stroke();
}), { rep: 1, an: 8 });
export const grass = () => tex(cv(256, 256, (g, w) => {
  g.fillStyle = '#66804a'; g.fillRect(0, 0, w, w);
  for (let i = 0; i < 5000; i++) { const l = 26 + R() * 17; g.fillStyle = `hsla(${78 + R() * 26},${26 + R() * 18}%,${l}%,.4)`; g.fillRect(R() * w, R() * w, 1 + R() * 3, 1 + R() * 3); }
}), { rep: 1 });
export const glow = () => tex(cv(128, 128, (g) => { const a = g.createRadialGradient(64, 64, 0, 64, 64, 64); a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(.18, 'rgba(255,255,255,.62)'); a.addColorStop(.5, 'rgba(255,255,255,.14)'); a.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); }));
export const blob = () => tex(cv(128, 128, (g) => { g.filter = 'blur(12px)'; g.fillStyle = 'rgba(0,0,0,1)'; g.fillRect(20, 20, 88, 88); }));
// เวเฟอร์: ลายดายกับเหลือบรุ้ง
export const wafer = () => tex(cv(512, 512, (g, w) => {
  const c = g.createConicGradient(.6, 256, 256); ['#7fa8d8', '#a58be0', '#e59ac0', '#f1c98a', '#a7dba0', '#7fd0dc', '#7fa8d8', '#b69be8', '#eab6b0', '#cfe0a0', '#7fa8d8'].forEach((k, i, a) => c.addColorStop(i / (a.length - 1), k));
  g.fillStyle = '#a9b3bb'; g.fillRect(0, 0, w, w); g.beginPath(); g.arc(256, 256, 250, 0, 7); g.clip(); g.fillStyle = c; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(150,162,172,.35)'; g.fillRect(0, 0, w, w);
  const n = 13, s = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const x = i * s, y = j * s; if (Math.hypot(x + s / 2 - 256, y + s / 2 - 256) > 224) continue; g.fillStyle = 'rgba(28,40,58,.34)'; g.fillRect(x + 2, y + 2, s - 4, s - 4); g.fillStyle = 'rgba(255,255,255,.22)'; g.fillRect(x + 5, y + 5, s * .4, s * .3); g.fillStyle = 'rgba(20,30,50,.35)'; g.fillRect(x + s * .55, y + 6, s * .3, s * .62); g.fillRect(x + 6, y + s * .55, s * .4, s * .28); }
}));
// แผ่นรวมป้าย: คืนตำแหน่ง uv ของแต่ละข้อความ
export function labels(list) {
  const cols = 2, W = 2048, ch = 128, rows = Math.ceil(list.length / cols), H = 2 ** Math.ceil(Math.log2(rows * ch)), uv = {};
  const c = cv(W, H, g => {
    g.textBaseline = 'middle';
    list.forEach((l, i) => {
      const x = (i % cols) * W / 2, y = Math.floor(i / cols) * ch; let fs = l.fs || 76; g.font = `600 ${fs}px "Chakra Petch","IBM Plex Sans Thai",sans-serif`;
      let tw = g.measureText(l.text).width; if (tw > 990) { fs *= 990 / tw; g.font = `600 ${fs}px "Chakra Petch","IBM Plex Sans Thai",sans-serif`; tw = 990; }
      g.fillStyle = l.color || '#33474d'; g.fillText(l.text, x + 12, y + ch / 2 + 6);
      uv[l.key] = { u0: x / W, u1: (x + tw + 24) / W, v0: 1 - (y + ch) / H, v1: 1 - y / H, asp: (tw + 24) / ch };
    });
  });
  return { tex: tex(c, { an: 8 }), uv };
}
