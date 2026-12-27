"""สร้างฉาก: ยอดเขา เสาหินปูน วิหาร เจดีย์ ซุ้มประตู ต้นไม้ (พร้อมอบเงา AO)   ใช้: python3 world.py <outdir>"""
import sys
import numpy as np
from numba import njit, prange
from scipy.ndimage import zoom, map_coordinates
from meshbin import write, i8n
OUT = sys.argv[1]; rng = np.random.default_rng(4); ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1)); A = np.array
_N = rng.random((64, 64, 64)).astype(np.float32)
def n3(p, f, s=0): q = (np.asarray(p, float) * f + s * 17.31) % 64; return map_coordinates(_N, q.reshape(-1, 3).T, order=1, mode='grid-wrap').reshape(q.shape[:-1]) * 2 - 1
def fbm(p, f, o=4, s=0): return sum(n3(p, f * 2 ** k, s + k) * .5 ** k for k in range(o))
def ridge(p, f, o=4, s=0): return sum((1 - 2 * np.abs(n3(p, f * 2 ** k, s + k))) * .5 ** k for k in range(o))
@njit(parallel=True, fastmath=True)
def _ao(P, N, V0, E1, E2, D, mx):
    out = np.ones(len(P), np.float32)
    for i in prange(len(P)):
        h = 0.; t = 0.; ox, oy, oz = P[i, 0] + N[i, 0] * .02, P[i, 1] + N[i, 1] * .02, P[i, 2] + N[i, 2] * .02
        for r in range(len(D)):
            dx, dy, dz = D[r]; c = dx * N[i, 0] + dy * N[i, 1] + dz * N[i, 2]
            if c < 0: dx, dy, dz, c = -dx, -dy, -dz, -c
            if c < .05: continue
            t += c; best = mx
            for k in range(len(V0)):
                a, b, e = E2[k]; px, py, pz = dy * e - dz * b, dz * a - dx * e, dx * b - dy * a; det = E1[k, 0] * px + E1[k, 1] * py + E1[k, 2] * pz
                if abs(det) < 1e-9: continue
                q = 1 / det; tx, ty, tz = ox - V0[k, 0], oy - V0[k, 1], oz - V0[k, 2]; u = (tx * px + ty * py + tz * pz) * q
                if u < 0 or u > 1: continue
                qx, qy, qz = ty * E1[k, 2] - tz * E1[k, 1], tz * E1[k, 0] - tx * E1[k, 2], tx * E1[k, 1] - ty * E1[k, 0]; v = (dx * qx + dy * qy + dz * qz) * q
                if v < 0 or u + v > 1: continue
                l = (a * qx + b * qy + e * qz) * q
                if l > .01 and l < best: best = l
            if best < mx: h += c * (1 - best / mx)
        out[i] = 1 - h / max(t, 1e-6)
    return out
def ao(P, N, T, mx=5., rays=20):
    d = np.random.default_rng(1).normal(size=(rays, 3)); d /= np.linalg.norm(d, axis=1, keepdims=True); f = lambda x: np.ascontiguousarray(x, np.float32); return _ao(f(P), f(N), f(P[T[:, 0]]), f(P[T[:, 1]] - P[T[:, 0]]), f(P[T[:, 2]] - P[T[:, 0]]), f(d), mx)
def vn(P, T):
    n = np.zeros_like(P); fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); [np.add.at(n, T[:, k], fn) for k in range(3)]; return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)
def grid(P, wrap=False, flip=False):
    a, b = P.shape[:2]; i, j = np.meshgrid(np.arange(a - 1), np.arange(b if wrap else b - 1), indexing='ij'); k = (j + 1) % b; q = [i * b + j, i * b + k, (i + 1) * b + j, (i + 1) * b + k]; T = np.concatenate([np.stack([q[0], q[2], q[1]], -1).reshape(-1, 3), np.stack([q[1], q[2], q[3]], -1).reshape(-1, 3)]); return T[:, ::-1] if flip else T
# ================================================================ ภูเขา
def edgeR(th): c = np.stack([np.cos(th), np.zeros_like(th), np.sin(th)], -1); return 88 + 11 * fbm(c, 1.6, 3, 3) + 5 * n3(c, 7, 9)
def height(x, z): p = np.stack([x, x * 0, z], -1); r = np.hypot(x, z); flat = ss(27, 44, r) * np.maximum(ss(24, 36, np.abs(x)), ss(-18, -4, z)); return flat * (1.1 + 1.9 * fbm(p, .035, 4, 1) + .35 * n3(p, .22, 2)) - .12 * ss(25.6, 26.6, r)
def mesa():
    nt = 200; th = np.arange(nt) / nt * 2 * np.pi; R = edgeR(th); rows = []
    for f in np.r_[np.linspace(0, .27, 7), .285, .295, .302, .31, np.linspace(.33, .9, 20), np.linspace(.92, 1, 6)]: rr = np.where(f < .32, f * 88, R * f + 0 * th) if f > 0 else th * 0 + .01; x, z = rr * np.cos(th), rr * np.sin(th); rows.append(np.stack([x, height(x, z) - 1.6 * ss(.93, 1, f) ** 2, z], -1))
    y0 = rows[-1][:, 1]
    for d in np.r_[np.linspace(.6, 12, 9), np.linspace(15, 95, 17)]:
        c = np.stack([np.cos(th) * 60, np.full(nt, -d * .35), np.sin(th) * 60], -1); rr = R + 1.2 + 4.5 * ss(0, 6, d) * ridge(c, .11, 3, 5) + 3.2 * fbm(c * A([1, 4, 1]), .09, 3, 7) * ss(0, 4, d) - 8 * ss(4, 40, d) + 16 * ss(45, 100, d); rows.append(np.stack([rr * np.cos(th), y0 - d, rr * np.sin(th)], -1))
    G = np.stack(rows); P = G.reshape(-1, 3); T = grid(G, True); N = vn(P, T)
    if N[:nt, 1].mean() < 0: T = T[:, ::-1]; N = -N
    cv = 1 - .55 * ss(.0, -1.2, ridge(P * A([1, .35, 1]), .11, 3, 5)) * ss(-.5, -3, P[:, 1]); return dict(name='mesa', attrs=dict(position=(P, 'f4', False), normal=(i8n(N), 'i1', True), ao=(np.c_[cv, cv, cv, cv] * 255, 'u1', True), index=(T.ravel(), 'u2', False)))
def pillar(s, rad, H):
    nt, nh = 34, 40; th = np.arange(nt) / nt * 2 * np.pi; rows = []; el = 1 + .28 * np.cos(2 * th + s)
    for k in range(nh):
        t = k / (nh - 1); u = min(t / .86, 1); y = H * (u - 1) + (0 if t < .86 else rad * .55 * np.sin((t - .86) / .14 * np.pi / 2)); cp = 1. if t < .86 else np.cos((t - .86) / .14 * np.pi / 2) ** .8 + .001; c = np.stack([np.cos(th) * rad, np.full(nt, y * .3), np.sin(th) * rad], -1)
        rr = rad * el * (1.18 - .34 * u + .12 * np.sin(u * 9 + s)) + rad * .24 * ridge(c, 1.9 / rad, 3, s) + rad * .13 * fbm(c * A([1, 4, 1]), 2.2 / rad, 3, s + 5); rows.append(np.stack([rr * cp * np.cos(th), np.full(nt, y) + rad * .10 * fbm(c, 3 / rad, 2, s) * (cp < .99), rr * cp * np.sin(th)], -1))
    G = np.stack(rows); P = G.reshape(-1, 3); T = grid(G, True); N = vn(P, T)
    if (N * P * A([1, 0, 1])).sum() < 0: T = T[:, ::-1]; N = -N
    cv = 1 - .6 * ss(.1, -1.1, ridge(P * A([1, .3, 1]), 1.9 / rad, 3, s)); return dict(name=f'pillar{s}', attrs=dict(position=(P, 'f4', False), normal=(i8n(N), 'i1', True), ao=(np.c_[cv, cv, cv, cv] * 255, 'u1', True), index=(T.ravel(), 'u2', False)))
# ================================================================ สถาปัตยกรรม
STONE, WOOD, WALL, TILE, GOLD, BEAM, DARK, GLOW = range(8)
class M:
    def __init__(s): s.p, s.n, s.u, s.m, s.t, s.o = [], [], [], [], [], 0
    def add(s, P, N, U, T, mat): s.p.append(P); s.n.append(N); s.u.append(U); s.m.append(np.full(len(P), mat)); s.t.append(T + s.o); s.o += len(P)
    def box(s, c, h, mat, sub=2.2, ry=0., faces='xXyYzZ'):
        c, h = A(c, float), A(h, float); R = A([[np.cos(ry), 0, np.sin(ry)], [0, 1, 0], [-np.sin(ry), 0, np.cos(ry)]])
        for a in range(3):
            for sg in (-1, 1):
                if ('xyz' if sg < 0 else 'XYZ')[a] not in faces: continue
                b, d = (a + 1) % 3, (a + 2) % 3; nb, nd = (max(2, min(9, int(np.ceil(2 * h[k] / sub)) + 1)) for k in (b, d)); q = np.zeros((nb, nd, 3)); q[..., a] = sg * h[a]; q[..., b] = np.linspace(-h[b], h[b], nb)[:, None]; q[..., d] = np.linspace(-h[d], h[d], nd)[None]; n = np.zeros(3); n[a] = sg
                U = np.stack([q[..., b] + c[b], q[..., d] + c[d]], -1) if a != 0 else np.stack([q[..., d] + c[d], q[..., b] + c[b]], -1); U = U if a != 1 else U; s.add((q.reshape(-1, 3) @ R.T) + c, np.tile(R @ n, (nb * nd, 1)), U.reshape(-1, 2), grid(q, flip=sg > 0), mat)
    def rev(s, c, prof, mat, n=14, sm=True):          # ชิ้นกลึง: prof=[(r,y)..]
        prof = A(prof, float); th = np.linspace(0, 2 * np.pi, n + 1); G = np.stack([np.stack([r * np.cos(th), np.full(n + 1, y), r * np.sin(th)], -1) for r, y in prof]); T = grid(G); P = G.reshape(-1, 3); N = vn(P, T); N = N.reshape(len(prof), n + 1, 3); k = N[:, 0] + N[:, -1]; N[:, 0] = N[:, -1] = k / np.maximum(np.linalg.norm(k, axis=1, keepdims=True), 1e-9); N = N.reshape(-1, 3)
        if (N[:, [0, 2]] * P[:, [0, 2]]).sum() < 0: T = T[:, ::-1]; N = -N
        U = np.stack([np.tile(th * prof[:, 0].max(), len(prof)), np.repeat(prof[:, 1], n + 1)], -1); s.add(P + A(c), N, U, T, mat)
    def tube(s, C, r, mat, n=8):
        C = A(C, float); r = np.broadcast_to(r, len(C)); t = np.gradient(C, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); a = np.cross(t, A([0, 1, .01])); a /= np.linalg.norm(a, axis=1, keepdims=True); b = np.cross(a, t); th = np.linspace(0, 2 * np.pi, n + 1); d = a[:, None] * np.cos(th)[None, :, None] + b[:, None] * np.sin(th)[None, :, None]; G = C[:, None] + d * r[:, None, None]; T = grid(G); fn = np.cross(G[1, 0] - G[0, 0], G[0, 1] - G[0, 0]); T = T if fn @ d[0, 0] > 0 else T[:, ::-1]; l = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]; s.add(G.reshape(-1, 3), d.reshape(-1, 3), np.stack([np.tile(th * r.max(), len(C)), np.repeat(l, n + 1)], -1), T, mat)
    def roof(s, c, W, D, w2, d2, H, curl=1.1, th=.22, nu=15, nv=7, orn=True, cap=True):
        """หลังคาจั่วปั้นหยาแอ่นโค้ง ปลายชายคางอน"""
        c = A(c, float); u = np.sin(np.linspace(-1, 1, nu) * np.pi / 2) * .55 + np.linspace(-1, 1, nu) * .45; v = np.linspace(0, 1, nv); hip = []
        for k in range(4):
            a = k * np.pi / 2; w, d, iw, idp = (W, D, w2, d2) if k % 2 == 0 else (D, W, d2, w2); R = A([[np.cos(a), 0, np.sin(a)], [0, 1, 0], [-np.sin(a), 0, np.cos(a)]]); cn = np.abs(u) ** 5; G = np.zeros((nv, nu, 3))
            for i, t in enumerate(v): e = (1 - t) ** 2.2; G[i, :, 0] = u * (w * (1 - t) + iw * t) * (1 + .045 * cn * e); G[i, :, 2] = (d * (1 - t) + idp * t) * (1 + .045 * cn * e); G[i, :, 1] = H * (.42 * t + .58 * t ** 1.9) + curl * cn * e
            P = G.reshape(-1, 3) @ R.T + c; T = grid(G, flip=True); N = vn(P, T); N, T = (N, T) if N[:, 1].mean() > 0 else (-N, T[:, ::-1]); sl = np.r_[0, np.cumsum(np.linalg.norm(np.diff(G[:, nu // 2], axis=0), axis=1))]; s.add(P, N, np.stack([G[..., 0], np.repeat(sl[:, None], nu, 1)], -1).reshape(-1, 2), T, TILE)
            B = G[:3].copy(); B[..., 1] -= th; s.add(B.reshape(-1, 3) @ R.T + c, -N[:3 * nu], B[..., [0, 2]].reshape(-1, 2), grid(B, flip=True)[:, ::-1] if (T == grid(G, flip=True)).all() else grid(B, flip=True), BEAM); F = np.stack([G[0], B[0]]); s.add(F.reshape(-1, 3) @ R.T + c, np.tile(R @ A([0, 0, 1.]), (2 * nu, 1)), np.stack([F[..., 0], F[..., 1]], -1).reshape(-1, 2), grid(F), GOLD); hip.append(G[:, -1] @ R.T + c)
        for q in hip: e = q[0] + (q[0] - q[1]) * A([.10, 0, .10]) + A([0, .28 * curl, 0]); s.tube(np.r_[[e], q] + A([0, .07, 0]), np.r_[.05, np.full(nv, .13)], TILE, 6)
        if cap and d2 < .5:
            y = c[1] + H + .12; s.tube([[c[0] - w2 - .2, y + .35, c[2]], [c[0] - w2, y + .08, c[2]], [c[0], y, c[2]], [c[0] + w2, y + .08, c[2]], [c[0] + w2 + .2, y + .35, c[2]]], .2, TILE, 8) if w2 > .5 else s.rev([c[0], y - .1, c[2]], [(.30, 0), (.34, .15), (.16, .3), (.24, .5), (.10, .75), (.02, 1.3)], GOLD, 10)
            if w2 > .5 and orn:
                for q in (-1, 1): s.tube([[c[0] + q * w2, y, c[2]], [c[0] + q * (w2 + .25), y + .55, c[2]], [c[0] + q * (w2 + .05), y + 1.0, c[2]], [c[0] + q * (w2 - .35), y + 1.15, c[2]]], [.24, .2, .13, .03], GOLD, 7)
    def out(s, name, mx=5.):
        P, N, U, m, T = map(np.concatenate, (s.p, s.n, s.u, s.m, s.t)); a = ao(P, N, T, mx); return dict(name=name, attrs=dict(position=(P, 'f4', False), normal=(i8n(N), 'i1', True), uv=(U, 'f4', False), aux=(np.c_[a * 255, m * 30, m * 0, m * 0], 'u1', True), index=(T.ravel(), 'u2' if len(P) < 65536 else 'u4', False)))
def col(m, x, y, z, h, r=.34): m.rev([x, y, z], [(r * 1.7, 0), (r * 1.7, .12), (r * 1.25, .3), (r * 1.05, .34)], STONE, 12); m.rev([x, y + .34, z], [(r, 0), (r, (h - .34) * .5), (r * .93, h - .34)], WOOD, 12)
def temple():
    m = M()
    for i, (w, d, h) in enumerate(((17, 11.5, .55), (16, 10.5, .55), (15, 9.5, .5))): y = i * .55; m.box([0, y + h / 2 - .3 * (i == 0), 0], [w, h / 2 + .3 * (i == 0), d], STONE, 3.4, faces='xXYzZ'); m.box([0, y + h - .05, 0], [w + .12, .07, d + .12], STONE, 5, faces='xXYzZy')
    for i in range(8): m.box([0, .10 + .2 * i - .1, 14.2 - .42 * i - 1.], [4.2, .10, 1.4], STONE, 3, faces='xXYZ')
    for x in (-4.5, 4.5): m.box([x, .75, 12.4], [.28, .95, 1.8], STONE, 2); m.rev([x, 1.7, 14], [(.36, 0), (.36, .2), (.2, .3), (.42, .62), (.3, .95), (.05, 1.1)], STONE, 10)
    Y = 1.6; X = np.linspace(-12.6, 12.6, 6)
    for x in X: [col(m, x, Y, z, 5.6) for z in (7.6, 3.4, -7.4)]
    for z in (0, -3.7): [col(m, x, Y, z, 5.6) for x in X[[0, -1]]]
    m.box([0, Y + 2.8, -7.3], [12.6, 2.8, .16], WALL, 2.4, faces='zZ'); [m.box([x, Y + 2.8, -2], [.16, 2.8, 5.4], WALL, 2.4, faces='xX') for x in (-12.6, 12.6)]; 
    for i in range(5): x = (X[i] + X[i + 1]) / 2; m.box([x, Y + 2.35, 3.35], [2.2, 2.35, .08], GLOW if i != 2 else DARK, 1.6, faces='Z'); m.box([x, Y + 5.1, 3.35], [2.2, .4, .10], WALL, 2.4, faces='Zy')
    for z in (7.6, 3.4, -7.4): m.box([0, Y + 5.35, z], [13.2, .30, .22], BEAM, 2.4); m.box([0, Y + 5.85, z], [13.4, .16, .34], BEAM, 2.4)
    for x in (-12.6, 12.6): m.box([x, Y + 5.35, 0], [.22, .30, 7.6], BEAM, 2.4); m.box([x, Y + 5.85, 0], [.34, .16, 7.8], BEAM, 2.4)
    for z in (7.75, -7.6):
        for x in np.linspace(-12.6, 12.6, 16): m.box([x, Y + 6.15, z], [.16, .16, .55], GOLD, 3); m.box([x, Y + 6.35, z], [.42, .09, .7], BEAM, 3)
    m.roof([0, Y + 6.35, 0], 16.6, 11.6, 10.6, 5.6, 2.9, 1.25, nu=21, cap=False); m.box([0, Y + 9.9, 0], [10.4, 1.3, 5.4], WALL, 2.2, faces='xXzZ'); m.box([0, Y + 10.8, 0], [10.7, .25, 5.7], BEAM, 2.4); [m.box([x, Y + 9.9, 5.43], [1.2, .75, .04], GLOW, 3, faces='Z') for x in (-7, -3.5, 0, 3.5, 7)]
    m.roof([0, Y + 11.1, 0], 13.8, 8.6, 6.6, .12, 4.6, 1.35, nu=19); m.box([0, Y + 6.9, 7.98], [1.9, .75, .08], BEAM, 2, faces='xXyYZ'); m.box([0, Y + 6.9, 8.04], [1.65, .52, .06], GOLD, 2, faces='Z'); return m.out('temple', 6.)
def pavilion():
    m = M(); m.box([0, .3, 0], [4.4, .6, 4.4], STONE, 2.4, faces='xXYzZ'); m.box([0, .92, 0], [4.55, .06, 4.55], STONE, 4)
    for x in (-3, 3): [col(m, x, .95, z, 3.6, .24) for z in (-3, 3)]
    for a in (-3, 3): m.box([0, 4.45, a], [3.3, .22, .16], BEAM, 2); m.box([a, 4.45, 0], [.16, .22, 3.3], BEAM, 2)
    m.roof([0, 4.7, 0], 4.9, 4.9, .12, .12, 3.0, .95, nu=11); return m.out('pavilion', 4.)
def pagoda():
    m = M(); y = -2.; m.box([0, y + 1.2, 0], [7.5, 1.4, 7.5], STONE, 3, faces='xXYzZ'); y += 2.6
    for i in range(7): w = 5.0 - i * .52; h = 3.3 - i * .2; m.box([0, y + h / 2, 0], [w, h / 2, w], WALL, 2.4, faces='xXzZ'); [m.box([sx * (w + .03), y + h * .45, 0] if sx else [0, y + h * .45, sz * (w + .03)], [.03 if sx else .55, h * .3, .55 if sx else .03], GLOW, 3) for sx, sz in ((1, 0), (-1, 0), (0, 1), (0, -1))]; [m.rev([sx * w, y, sz * w], [(.22, 0), (.2, h)], WOOD, 6) for sx in (-1, 1) for sz in (-1, 1)]; y += h; l = i == 6; m.roof([0, y, 0], w + 2.1, w + 2.1, .1 if l else w - .6, .1 if l else w - .6, 3.6 if l else 1.25, .85, nu=9, nv=5, cap=l); y += 1.0
    m.rev([0, y + 2.7, 0], [(.35, 0), (.2, .8), (.4, 1.2), (.15, 1.6), (.3, 2.), (.1, 2.4), (.2, 2.8), (.03, 4.6)], GOLD, 8); return m.out('pagoda', 5.)
def gate():
    m = M(); H = (6.2, 8.2, 8.2, 6.2)
    for x, h in zip((-8.2, -3.6, 3.6, 8.2), H): m.box([x, .55, 0], [.75, .75, 1.2], STONE, 2, faces='xXYzZ'); m.rev([x, 1.2, 0], [(.40, 0), (.40, h * .5), (.37, h)], WOOD, 12)
    for a, b, y in ((-3.6, 3.6, 8.6), (-3.6, 3.6, 7.1), (-8.2, -3.6, 6.6), (-8.2, -3.6, 5.5), (3.6, 8.2, 6.6), (3.6, 8.2, 5.5)): m.box([(a + b) / 2, y, 0], [(b - a) / 2 + .5, .30, .26], BEAM, 2)
    m.box([0, 7.85, 0], [2.0, .46, .12], GOLD, 2); [m.box([x, 6.05, 0], [1.9, .25, .1], GOLD, 2) for x in (-5.9, 5.9)]; m.roof([0, 9.1, 0], 5.4, 1.9, 4.2, .1, 1.6, .9, nu=13, nv=5); [m.roof([x, 7.1, 0], 3.3, 1.6, 2.2, .1, 1.3, .7, nu=11, nv=5) for x in (-6.4, 6.4)]; return m.out('gate', 4.)
def brazier(): m = M(); m.rev([0, 0, 0], [(.75, -.1), (.75, .18), (.52, .30), (.34, .55), (.26, 1.1), (.36, 1.4), (.72, 1.75), (.80, 2.02), (.72, 2.04), (.62, 1.9), (.0, 1.84)], STONE, 14); return m.out('brazier', 1.2)
def altar(): m = M(); [m.rev([0, y, 0], [(r, -.3), (r, h - .12), (r + .14, h - .1), (r + .14, h), (0, h + .005)], STONE, 40) for r, y, h in ((9.4, 0, .45), (8.6, .45, .45), (7.9, .9, .45))]; return m.out('altar', 3.)
# ================================================================ ต้นไม้
def tree(name, kind, seed, small=False):
    r = np.random.default_rng(seed); m = M(); leaf = []; H = {'pine': 7.5, 'maple': 5.6}[kind] * (.8 if small else 1); k = 9 if not small else 5; t = np.linspace(0, 1, k); bend = r.normal(size=2) * (.9 if kind == 'pine' else .5)
    C = np.stack([bend[0] * np.sin(t * 3.4) + bend[1] * t ** 2, t * H * (.93 if kind == 'pine' else .55) - .4, bend[1] * np.sin(t * 2.6 + 1) * .7 - bend[1] * .59], 1); m.tube(C, np.interp(t, [0, .08, 1], [.42, .27, .06 if kind == 'pine' else .13]) * (.8 if small else 1), 0, 7 if not small else 5)
    pads = []
    if kind == 'pine':
        for i in range(8 if not small else 4): h = .34 + .66 * (i + .5) / (8 if not small else 4); a = i * 2.4 + r.random(); L = (1 - h) * 3.4 + .7 + r.random() * .5; b = A([np.interp(h, t, C[:, j]) for j in range(3)]); e = b + A([np.cos(a) * L, .35 + r.random() * .3, np.sin(a) * L]); m.tube([b, (b + e) / 2 + [0, -.12, 0], e], [.10, .07, .03], 0, 5) if not small else 0; pads.append((e * .8 + b * .2, (1.55 - .7 * (h - .34)) * (1. if not small else 1.3), .42))
        pads.append((C[-1] + [0, .25, 0], 1.0, .5)); nc = 20 if not small else 11
    else:
        for i in range(7): a = i * 2.4; e = C[-1] + A([np.cos(a) * 1.5, .5 + r.random() * 1.4, np.sin(a) * 1.5]) * (1 if i else 0) + [0, .9, 0]; m.tube([C[-1], (C[-1] + e) / 2 + [0, -.1, 0], e], [.12, .08, .03], 0, 5); pads.append((e, 1.45, .95))
        nc = 22
    ctr = A([p[0] for p in pads]).mean(0); P, N, U, F, T = [], [], [], [], []
    for c, R, fl in pads:
        for _ in range(nc):
            d = r.normal(size=3); d /= np.linalg.norm(d); q = c + d * A([R, R * fl, R]) * r.random() ** .4 * .85; s = (R * .62 if kind == 'pine' else R * .60) * r.uniform(.8, 1.2); n = d * A([.6, .4, .6]) + A([0, 1.0 if kind == 'pine' else .25, 0]) + r.normal(size=3) * .35; n /= np.linalg.norm(n); a = np.cross(n, r.normal(size=3)); a /= np.linalg.norm(a); b = np.cross(n, a); o = len(P) * 4
            P.append([q - a * s - b * s, q + a * s - b * s, q + a * s + b * s, q - a * s + b * s]); sn = (q - c) / A([R, R * fl * 1.4, R]) + (q - ctr) * .16 + A([0, .5, 0]); sn /= np.linalg.norm(sn); N.append([sn] * 4); cx, cy = {'pine': (0, 0) if r.random() < .5 else (.5, .5), 'maple': (.5, 0)}[kind]; e = .012; U.append([(cx + e, cy + .5 - e), (cx + .5 - e, cy + .5 - e), (cx + .5 - e, cy + e), (cx + e, cy + e)]); F.append([np.clip(.45 + .55 * (d[1] * .6 + .4) * min(1, np.linalg.norm(q - c) / R + .3), .3, 1)] * 4); T += [[o, o + 1, o + 2], [o, o + 2, o + 3]]
    m.add(A(P).reshape(-1, 3), A(N).reshape(-1, 3), A(U).reshape(-1, 2), A(T), 1); P2, N2, U2, mm, T2 = map(np.concatenate, (m.p, m.n, m.u, m.m, m.t)); a = np.r_[np.full(len(P2) - len(F) * 4, .75), A(F).ravel()]
    U2[:len(P2) - len(F) * 4] = .008
    return dict(name=name, attrs=dict(position=(P2, 'f4', False), normal=(i8n(N2), 'i1', True), uv=(U2, 'f4', False), aux=(np.c_[a * 255, mm * 255, np.clip(P2[:, 1] / H, 0, 1) * 255, mm * 0], 'u1', True), index=(T2.ravel(), 'u2', False)))
g = np.linspace(-110, 110, 128); X, Z = np.meshgrid(g, g, indexing='xy'); th = np.arange(128) / 128 * 2 * np.pi
write(OUT + '/world.bin', [mesa()] + [pillar(i, *a) for i, a in enumerate(((16, 150), (24, 170), (12, 130), (34, 190)))] + [temple(), pavilion(), pagoda(), gate(), brazier(), altar(), tree('pineA', 'pine', 1), tree('pineB', 'pine', 5), tree('maple', 'maple', 2), tree('pineS', 'pine', 3, True), dict(name='height', attrs=dict(h=(height(X, Z), 'f4', False)))], dict(edge=edgeR(th).round(2).tolist(), grid=[128, 110]))
