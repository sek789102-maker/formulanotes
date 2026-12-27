import numpy as np
import fast_simplification
from skimage.measure import marching_cubes
V = lambda *a: np.array(a, float)
ln = lambda p: np.sqrt((p * p).sum(-1))
def smin(a, b, k): h = np.clip(.5 + .5 * (b - a) / k, 0, 1); return b * (1 - h) + a * h - k * h * (1 - h)
def smax(a, b, k): return -smin(-a, -b, k)
def ss(a, b, x): t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def ell(p, c, r): q = (p - c) / r; k = ln(q); return k * (k - 1) / np.maximum(ln(q / r), 1e-6)
def cap(p, a, b, ra, rb=None):            # แคปซูลปลายเรียว
    rb = ra if rb is None else rb; ab = b - a; h = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1); return ln(p - a - h[..., None] * ab) - (ra + (rb - ra) * h)
def box(p, c, s, r=0.): q = np.abs(p - c) - (V(*s) - r); return ln(np.maximum(q, 0)) + np.minimum(q.max(-1), 0) - r
def rot(p, c, ax, deg):
    a = np.radians(deg); s, k = np.sin(a), np.cos(a); q = p - c; x, y, z = q[..., 0], q[..., 1], q[..., 2]
    if ax == 'x': r = np.stack([x, k * y + s * z, -s * y + k * z], -1)
    elif ax == 'y': r = np.stack([k * x - s * z, y, s * x + k * z], -1)
    else: r = np.stack([k * x + s * y, -s * x + k * y, z], -1)
    return r + c
_h = lambda i, s: np.modf(np.sin(i @ V(127.1, 311.7, 74.7) + s) * 43758.5453)[0] % 1
def noise(p, s=0.):
    i = np.floor(p); f = p - i; f = f * f * (3 - 2 * f); r = 0
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1): r = r + _h(i + V(a, b, c), s) * (f[..., 0] if a else 1 - f[..., 0]) * (f[..., 1] if b else 1 - f[..., 1]) * (f[..., 2] if c else 1 - f[..., 2])
    return r * 2 - 1
def fbm(p, o=4, s=0.): return sum(noise(p * 2 ** k + k * 7.3, s) * .5 ** k for k in range(o))
def mesh(f, lo, hi, res, tris, eps=None):
    """f(p)->ระยะ ; คืน จุด, นอร์มัล(จากเกรเดียนต์), สามเหลี่ยม"""
    lo, hi = V(*lo), V(*hi); n = np.ceil((hi - lo) / res).astype(int) + 1; ax = [lo[i] + np.arange(n[i]) * res for i in range(3)]
    d = np.empty(n, np.float32)
    for i in range(n[0]): Y, Z = np.meshgrid(ax[1], ax[2], indexing='ij'); d[i] = f(np.stack([np.full_like(Y, ax[0][i]), Y, Z], -1))
    v, t, _, _ = marching_cubes(d, 0.); v = v * res + lo
    if len(t) > tris: v, t = fast_simplification.simplify(v.astype(np.float32), t.astype(np.int32), 1 - tris / len(t), agg=4)
    v = v.astype(float); e = eps or res * .7; g = np.stack([f(v + V(*(np.eye(3)[a] * e))) - f(v - V(*(np.eye(3)[a] * e))) for a in range(3)], 1); g /= np.maximum(ln(g), 1e-9)[:, None]
    fn = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    if (fn * g[t[:, 0]]).sum() < 0: t = t[:, ::-1]
    return v, g, t
def ao(v, n, f, L=(.02, .05, .1, .2), k=1.):
    a = 0
    for i, l in enumerate(L): a = a + np.clip(l - f(v + n * l), 0, None) / l * .5 ** i
    return np.clip(1 - a * k * .55, .15, 1)
