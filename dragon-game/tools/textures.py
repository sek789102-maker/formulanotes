"""พื้นผิวทั้งหมดสร้างจากคณิตศาสตร์ (ต่อขอบได้) + รวม flipbook ไฟ   ใช้: python3 textures.py <outdir> <fxdir>"""
import sys, os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy.ndimage import gaussian_filter as gf, map_coordinates
from scipy.spatial import cKDTree
OUT, FX = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(11); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def spec(n, beta, lo=1, hi=1e9, an=(1, 1)):
    k = np.hypot(np.fft.fftfreq(n)[:, None] * n * an[0], np.fft.fftfreq(n)[None] * n * an[1]); f = np.where((k >= lo) & (k <= hi), np.maximum(k, 1e-6) ** -beta, 0); x = np.fft.ifft2(np.fft.fft2(rng.normal(size=(n, n))) * f).real; return x / x.std()
nm = lambda x: (x - x.min()) / np.ptp(x)
def worley(n, c, k=2):
    p = rng.random((c, 2)); q = np.concatenate([p + [i, j] for i in (-1, 0, 1) for j in (-1, 0, 1)]); y, x = np.mgrid[:n, :n] / n; d, i = cKDTree(q).query(np.stack([y, x], -1).reshape(-1, 2), k=k); return d.reshape(n, n, k) * np.sqrt(c), (i % c).reshape(n, n, k)
def normal(h, s): gx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; gy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s; n = np.stack([-gx, gy, np.ones_like(h)], -1); return n / np.linalg.norm(n, axis=-1, keepdims=True) * .5 + .5
def save(a, name, q=90, **k): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{name}.webp', **({'quality': q, 'method': 6} | k)); print(name, a.shape, os.path.getsize(f'{OUT}/{name}.webp') // 1024, 'KB')
def warp(a, dx, dy): n = len(a); y, x = np.mgrid[:n, :n].astype(float); return map_coordinates(a, [(y + dy) % n, (x + dx) % n], order=1, mode='wrap')
# noise: R=เมฆ fbm G=ridged B=worley
n = 512; r = 1 - np.abs(spec(n, 1.75, 2)) / 2.2; w = sum(worley(n, c)[0][..., 0] * a for c, a in ((40, .55), (160, .3), (640, .15)))
save(np.stack([nm(np.clip(spec(n, 1.8, 2), -2.6, 2.6)), np.clip(r, 0, 1) ** 1.5, 1 - nm(w)], -1), 'noise', lossless=True)
# หิน
n = 1024; f = spec(n, 1.6, 2); st = warp(spec(n, 1.3, 3, 1e9, (1, 6)), f * 14, f * 22); d, i = worley(n, 60); cr = ss(.0, .10, warp(d[..., 1] - d[..., 0], f * 18, st * 12)); d2, _ = worley(n, 500); cr2 = ss(0, .12, warp(d2[..., 1] - d2[..., 0], f * 9, f * 7))
h = .42 * nm(f) + .30 * nm(st) + .22 * cr + .10 * cr2 + .05 * nm(spec(n, .6, 40)); c = np.array([.50, .47, .43]) * (.55 + .62 * nm(h))[..., None]; c = c * (1 - .28 * ss(.4, 1.5, st)[..., None] * np.array([.3, .7, 1.])); c = c * (1 - .35 * (1 - cr)[..., None]); mo = ss(.3, 1.4, spec(n, 1.7, 3)) * .4; c = c * (1 - mo[..., None]) + mo[..., None] * np.array([.27, .30, .17]) * (.6 + .7 * nm(h))[..., None]
save(c, 'rock_c', 86); save(normal(h, 11), 'rock_n', 90)
# หญ้า/ดิน
g = spec(n, .9, 8); bl = gf(rng.random((n, n)), (3.2, .6), mode='wrap'); bl = nm(warp(bl, f * 10, f * 6)); bl2 = nm(warp(gf(rng.random((n, n)), (.7, 2.6), mode='wrap'), g * 5, f * 12)); h = .55 * np.maximum(bl, bl2 * .95) + .35 * nm(f) + .1 * nm(g); dirt = ss(.5, 1.6, spec(n, 1.8, 2))
c = np.stack([.20 + .20 * h, .27 + .27 * h, .09 + .09 * h], -1) * (.72 + .5 * nm(f))[..., None]; c = c * (1 - .7 * dirt[..., None]) + .7 * dirt[..., None] * np.array([.36, .28, .19]) * (.6 + .6 * h)[..., None]
save(c, 'grass_c', 84); save(normal(gf(h, .8, mode='wrap'), 8), 'grass_n', 86)
# พื้นลานหิน: แผ่นหินเรียงสลับ
rows = 8; y, x = np.mgrid[:n, :n] / n * rows; row = y.astype(int); xs = (x + (row % 2) * .5) % rows; col = (xs / 1.).astype(int); fx, fy = xs % 1, y % 1; e = np.minimum(np.minimum(fx, 1 - fx), np.minimum(fy, 1 - fy)) + f * .006 + spec(n, 1.2, 10) * .004; id_ = rng.random((rows, rows))[row % rows, col % rows]; id2 = rng.random((rows, rows))[row % rows, col % rows]
b = ss(.012, .055, e); sl = nm(spec(n, 1.3, 4)); ck = ss(0, .035, warp(d[..., 1] - d[..., 0], f * 20, st * 10)); ck = np.where(id2 > .62, ck, 1.); h = b * (.62 + .10 * id_ + .12 * sl) + .06 * ck * b + ((fx - .5) * (id_ - .5) + (fy - .5) * (id2 - .5)) * .12 * b
c = np.array([.52, .50, .46]) * (.66 + .30 * id_ + .22 * (sl - .5))[..., None]; c = c * (.35 + .65 * b[..., None]) * (.72 + .28 * ck[..., None]); m = (1 - b) * ss(-.6, 1., spec(n, 1.7, 2)); c = c * (1 - .7 * m[..., None]) + .7 * m[..., None] * np.array([.20, .25, .10])
save(c, 'pave_c', 88); save(normal(gf(h, .7, mode='wrap'), 16), 'pave_n', 90)
# ใบไม้: 2x2 (สน, เมเปิล, หญ้า, สนพุ่ม)
Z = 1024; im = Image.new('RGBA', (Z, Z), (0, 0, 0, 0)); H = Z // 2
def cell(fn, k):
    a = Image.new('RGBA', (H * 2, H * 2), (0, 0, 0, 0)); fn(ImageDraw.Draw(a)); a = np.asarray(a.resize((H, H), Image.LANCZOS)).astype(float); al = a[..., 3:] / 255; bl = [a[..., :3] * al, al]
    for s in (2, 6, 16): bl = [bl[0] + (1 - np.clip(bl[1], 0, 1)) * gf(a[..., :3] * al, (s, s, 0)), bl[1] + (1 - np.clip(bl[1], 0, 1)) * gf(al, (s, s, 0))]
    rgb = bl[0] / np.maximum(bl[1], 1e-3); im.paste(Image.fromarray(np.concatenate([np.clip(rgb, 0, 255), a[..., 3:]], -1).astype(np.uint8)), ((k % 2) * H, (k // 2) * H))
S2 = H * 2
def pine(dr, nt=26, sp=.40):
    for t in sorted(rng.random(nt)):
        cx, cy = S2 * (.5 + sp * rng.normal() * .55), S2 * (.56 + sp * .8 * rng.normal() * .5); cx, cy = np.clip([cx, cy], S2 * .16, S2 * .84); 
        for _ in range(64): a = rng.normal(-np.pi / 2, 1.05); l = S2 * rng.uniform(.07, .145); q = .55 + .75 * t + rng.normal() * .12; dr.line([cx, cy, cx + np.cos(a) * l, cy + np.sin(a) * l], fill=(int(44 * q), int(88 * q), int(52 * q), 255), width=4)
def maple(dr):
    for t in sorted(rng.random(120)):
        r = S2 * .37 * np.sqrt(rng.random()); a = rng.random() * 6.283; cx, cy = S2 / 2 + r * np.cos(a), S2 / 2 + r * np.sin(a) * .85; s = S2 * rng.uniform(.035, .058); o = rng.random() * 6.28; pts = []
        for k in range(10): rr = s * (1 if k % 2 == 0 else .42); pts.append((cx + rr * np.cos(o + k * .628), cy + rr * np.sin(o + k * .628) * .8))
        q = .55 + .55 * t; g_ = rng.uniform(34, 104); dr.polygon(pts, fill=(int(214 * q), int(g_ * q), int(34 * q), 255))
def grass(dr):
    for t in sorted(rng.random(34)):
        x0 = S2 * rng.uniform(.22, .78); hh = S2 * rng.uniform(.45, .95); b = S2 * rng.normal() * .15; wd = S2 * .016; q = .6 + .55 * t; L, R = [], []
        for k in np.linspace(0, 1, 10): cx = x0 + b * k * k; yy = S2 - hh * k; ww = wd * (1 - k ** 1.5); L.append((cx - ww, yy)); R.append((cx + ww, yy))
        dr.polygon(L + R[::-1], fill=(int(112 * q), int(134 * q), int(56 * q), 255))
cell(pine, 0); cell(maple, 1); cell(grass, 2); cell(lambda d_: pine(d_, 44, .5), 3); im.paste((70, 52, 40, 255), (0, 0, 28, 28)); im.save(f'{OUT}/leaf.webp', quality=88, method=6, exact=True); print('leaf', os.path.getsize(f'{OUT}/leaf.webp') // 1024, 'KB')
# ---------- รวม flipbook จากข้อมูลจำลองดิบ (ตัดขอบว่างทิ้งเพื่อลด overdraw)
def flip(k, cw, ch, crop, fmax, fade=(0, 0)):
    A = np.load(f'{FX}/{k}.webp.npy').astype(np.float32); N, W, Ht, _ = A.shape; A = A[:, int(crop[0] * W):int(crop[1] * W), int(crop[2] * Ht):int(crop[3] * Ht)]; A[..., 0] /= max(np.percentile(A[..., 0], 99.95), 1e-3); A[..., 1] = np.sqrt(np.clip(A[..., 1] / fmax, 0, 1)); at = np.zeros((ch * 8, cw * 8, 3))
    ex = np.clip(np.minimum(np.linspace(0, 1, cw), np.linspace(1, 0, cw)) / .07, 0, 1); ey = np.clip(np.minimum(np.linspace(1, 0, ch) / (.07 + fade[0]), np.linspace(0, 1, ch) / (.07 + fade[1])), 0, 1); m = (ss(0, 1, ey)[:, None] * ss(0, 1, ex)[None])[..., None]
    for i, q in enumerate(A): at[i // 8 * ch:(i // 8 + 1) * ch, i % 8 * cw:(i % 8 + 1) * cw] = np.stack([np.asarray(Image.fromarray(q[..., c].T[::-1]).resize((cw, ch), Image.BICUBIC)) for c in range(3)], -1) * m
    save(at, 'fx_' + k, lossless=True)
flip('explosion', 256, 256, (.14, .90, .16, .98), 5.); flip('flame', 192, 192, (.17, .89, .20, .92), 4.); flip('torch', 128, 256, (.02, .98, .04, .98), 4., (.02, .45)); flip('smoke', 192, 192, (.06, .96, .06, .96), 1.)
