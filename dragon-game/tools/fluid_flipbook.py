"""
จำลองไฟ/ควัน/ระเบิดด้วยสมการของไหล 3 มิติ (semi-Lagrangian MacCormack + FFT pressure projection + vorticity confinement + combustion)
แล้วเรนเดอร์แบบ volume เป็น flipbook 8x8  ช่องสี: R = แสงที่ควันสะท้อน, G = ความร้อน(ไฟ), B = ความทึบ
ใช้: python3 fluid_flipbook.py <explosion|flame|torch|smoke> <out.webp> [N] [cell]
"""
import sys, time
import numpy as np
from numba import njit, prange
import scipy.fft as sf
from PIL import Image

@njit(parallel=True, fastmath=True)
def advect(q, u, v, w, dt, out):
    n0, n1, n2 = q.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                x = min(max(i - dt * u[i, j, k], 0.), n0 - 1.001); y = min(max(j - dt * v[i, j, k], 0.), n1 - 1.001); z = min(max(k - dt * w[i, j, k], 0.), n2 - 1.001)
                a, b, c = int(x), int(y), int(z); fx, fy, fz = x - a, y - b, z - c
                out[i, j, k] = ((q[a, b, c] * (1 - fz) + q[a, b, c + 1] * fz) * (1 - fy) + (q[a, b + 1, c] * (1 - fz) + q[a, b + 1, c + 1] * fz) * fy) * (1 - fx) + \
                               ((q[a + 1, b, c] * (1 - fz) + q[a + 1, b, c + 1] * fz) * (1 - fy) + (q[a + 1, b + 1, c] * (1 - fz) + q[a + 1, b + 1, c + 1] * fz) * fy) * fx

@njit(parallel=True, fastmath=True)
def limit(q0, q1, q2, out):               # MacCormack + clamp กับค่าเพื่อนบ้าน
    n0, n1, n2 = q0.shape
    for i in prange(n0):
        for j in range(n1):
            for k in range(n2):
                r = q1[i, j, k] + .5 * (q0[i, j, k] - q2[i, j, k]); lo = hi = q1[i, j, k]
                for d in (-1, 1):
                    for t in (q1[min(max(i + d, 0), n0 - 1), j, k], q1[i, min(max(j + d, 0), n1 - 1), k], q1[i, j, min(max(k + d, 0), n2 - 1)]):
                        lo = min(lo, t); hi = max(hi, t)
                out[i, j, k] = min(max(r, lo), hi)

class Sim:
    def __init__(s, n, ny):
        s.sh = (n, ny, n); z = lambda: np.zeros(s.sh, np.float32)
        s.u, s.v, s.w, s.T, s.D, s.F = z(), z(), z(), z(), z(), z(); s.a, s.b, s.c = z(), z(), z()
        kx, ky, kz = (2 * np.pi * np.fft.fftfreq(m).astype(np.float32) for m in s.sh); kz = kz[:s.sh[2] // 2 + 1]; kz = np.abs(kz)
        s.K = np.meshgrid(np.sin(kx), np.sin(ky), np.sin(kz), indexing='ij'); s.k2 = sum(k * k for k in s.K); s.k2[s.k2 < 1e-6] = 1e9
        e = np.minimum.reduce(np.meshgrid(*[np.minimum(np.arange(m), m - 1 - np.arange(m)) for m in s.sh], indexing='ij')); s.edge = np.clip(e / 7., 0, 1).astype(np.float32)
    def adv(s, q, dt):
        advect(q, s.u, s.v, s.w, dt, s.a); advect(s.a, s.u, s.v, s.w, -dt, s.b); r = np.empty_like(q); limit(q, s.a, s.b, r); return r
    def project(s, div=None):
        U = [sf.rfftn(q, workers=2) for q in (s.u, s.v, s.w)]
        d = 1j * sum(k * q for k, q in zip(s.K, U))
        if div is not None: d = d - sf.rfftn(div, workers=2)
        p = -d / s.k2
        s.u, s.v, s.w = (sf.irfftn(q - 1j * k * p, s.sh, workers=2).astype(np.float32) for k, q in zip(s.K, U))
    def confine(s, eps):
        g = lambda q, a: (np.roll(q, -1, a) - np.roll(q, 1, a)) * .5
        ox, oy, oz = g(s.w, 1) - g(s.v, 2), g(s.u, 2) - g(s.w, 0), g(s.v, 0) - g(s.u, 1)
        m = np.sqrt(ox * ox + oy * oy + oz * oz); nx, ny, nz = g(m, 0), g(m, 1), g(m, 2); l = 1 / (np.sqrt(nx * nx + ny * ny + nz * nz) + 1e-4)
        nx *= l; ny *= l; nz *= l
        s.u += eps * (ny * oz - nz * oy); s.v += eps * (nz * ox - nx * oz); s.w += eps * (nx * oy - ny * ox)
    def step(s, dt, buoy, weight, cool, eps, burn, soot, expand, ddis=1., vdamp=1.):
        f = s.F * min(1, burn * dt); s.F -= f; s.T += f * 1.6; s.D += f * soot
        s.v += dt * (buoy * s.T - weight * s.D)
        s.confine(eps * dt); s.project(f * expand if expand else None)
        for q in (s.u, s.v, s.w): q *= s.edge * vdamp; np.clip(q, -8, 8, q)
        u, v, w = s.adv(s.u, dt), s.adv(s.v, dt), s.adv(s.w, dt); s.T, s.D, s.F = s.adv(s.T, dt), s.adv(s.D, dt), s.adv(s.F, dt); s.u, s.v, s.w = u, v, w
        s.T = np.maximum(s.T - dt * cool * (.25 * s.T + s.T ** 3 * .75), 0) * (.3 + .7 * s.edge); s.D *= ddis * (.6 + .4 * s.edge); s.F *= s.edge

@njit(parallel=True, fastmath=True)
def render(T, D, kd, ke, light, out):
    n0, n1, n2 = T.shape
    for i in prange(n0):
        for j in range(n1):
            tr, L, E = 1., 0., 0.
            for k in range(n2):
                d = D[i, j, k] * kd; t = T[i, j, k]; em = max(t - .10, 0.) ** 1.6 * ke; a = 1 - np.exp(-d)
                L += tr * a * light[i, j, k]; E += tr * em; tr *= 1 - a; tr *= np.exp(-em * .25)
            out[i, j, 0] = L; out[i, j, 1] = E; out[i, j, 2] = 1 - tr

def shade(s, kd, ke):
    # แสงส่องเฉียงจากบน: สะสมความทึบตามแกน y แล้วเบลอเล็กน้อยเหมือน multiple scattering
    c = np.cumsum(s.D[:, ::-1], 1)[:, ::-1] - s.D * .5; c = .6 * c + .2 * np.roll(c, 2, 0) + .2 * np.roll(c, -3, 2)
    li = np.exp(-c * kd * .55) * .8 + np.exp(-c * kd * .12) * .2
    o = np.zeros(s.sh[:2] + (3,), np.float32); render(s.T, s.D, kd, ke, li.astype(np.float32), o); return o

def noise(n, ny, seed, f):
    r = np.random.default_rng(seed); o = np.zeros((n, ny, n), np.float32)
    from scipy.ndimage import zoom
    a = 1.
    for k in range(4):
        m = int(f * 2 ** k) + 1; q = r.normal(size=(m, max(2, int(m * ny / n)), m)).astype(np.float32); o += a * zoom(q, [n / q.shape[0], ny / q.shape[1], n / q.shape[2]], order=1)[:n, :ny, :n]; a *= .55
    return o / o.std()

def main():
    kind, out = sys.argv[1], sys.argv[2]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 128; cell = int(sys.argv[4]) if len(sys.argv) > 4 else 256
    h = n / 128; ny = n; s = Sim(n, ny); X, Y, Z = np.meshgrid(*[(np.arange(m) + .5) / n - .5 * (m / n) for m in s.sh], indexing='ij'); X, Y, Z = (q.astype(np.float32) for q in (X, Y, Z))
    nz = noise(n, ny, 3, 5); r = np.sqrt(X * X + Y * Y + Z * Z); fr = []; t0 = time.time(); sub = 3
    ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
    if kind in ('explosion', 'flame', 'smoke'):
        cy = {'explosion': -.10, 'flame': -.05, 'smoke': -.03}[kind]; R = {'explosion': .095, 'flame': .10, 'smoke': .15}[kind]
        rr = np.sqrt(X * X + (Y - cy) ** 2 + Z * Z) + nz * .028; b = ss(R * 1.1, R * .7, rr)
        dirs = np.random.default_rng(5).normal(size=(26, 3)); dirs /= np.linalg.norm(dirs, axis=1, keepdims=True); jet = np.zeros_like(X)
        for d in dirs: jet = np.maximum(jet, np.exp(((X * d[0] + (Y - cy) * d[1] + Z * d[2]) / (np.sqrt(X * X + (Y - cy) ** 2 + Z * Z) + .02) - 1) * 26))
        P = {'explosion': dict(F=2.4, T=.8, D=.3, v=4.4, turb=1.6), 'flame': dict(F=1.7, T=.9, D=.02, v=3.6, turb=1.8), 'smoke': dict(F=0, T=.05, D=1.2, v=4.0, turb=2.2)}[kind]
        s.F[:] = b * P['F'] * np.clip(.7 + .75 * noise(n, ny, 9, 7), 0, 2.6); s.T[:] = b * P['T']; s.D[:] = b * P['D'] * (1 + .4 * nz)
        s.D = np.maximum(s.D, 0); amp = P['v'] * h * b * (.45 + 1.2 * jet + .25 * nz); q = np.sqrt(X * X + (Y - cy) ** 2 + Z * Z) + .02
        s.u += amp * X / q; s.v += amp * (Y - cy) / q; s.w += amp * Z / q
        ps = [noise(n, ny, 20 + a, 6) * ss(R * 2.2, R * .8, rr) * P['turb'] * h * 128 / 26 for a in range(3)]; g = lambda q, a: (np.roll(q, -1, a) - np.roll(q, 1, a)) * .5
        s.u += g(ps[2], 1) - g(ps[1], 2); s.v += g(ps[0], 2) - g(ps[2], 0); s.w += g(ps[1], 0) - g(ps[0], 1)
        A = {'explosion': dict(buoy=.026 * h, weight=.0, cool=.046, eps=.12, burn=.06, soot=.75, expand=1.25, ddis=.992, vdamp=.982),
             'flame': dict(buoy=.022 * h, weight=0, cool=.058, eps=.13, burn=.07, soot=.14, expand=1.2, ddis=.975, vdamp=.982),
             'smoke': dict(buoy=.012 * h, weight=0, cool=.01, eps=.12, burn=0, soot=0, expand=0, ddis=.987, vdamp=.980)}[kind]
        for f in range(64):
            fr.append(shade(s, {'explosion': .26, 'flame': .14, 'smoke': .20}[kind] / h, {'explosion': .26, 'flame': .19, 'smoke': 0}[kind] / h))
            for _ in range(sub if f > 6 else 2): s.step(1., **A)
            if f % 8 == 0: print(kind, f, round(time.time() - t0), 's Tmax', s.T.max().round(2), 'D', s.D.max().round(2), flush=True)
    else:                                   # เปลวไฟต่อเนื่อง วนลูปได้
        src = ss(.17, .07, np.sqrt(X * X + Z * Z)) * ss(.045, .0, np.abs(Y + .42)); total = 60 + 64 + 20; top = ss(.47, .25, Y)
        for f in range(total):
            for q in range(3):
                t = f * 3 + q; m = src * (.75 + .5 * np.roll(nz, (t * 3) % ny, 1)); s.F = np.maximum(s.F, np.clip(m, 0, 1.3) * .9); s.T = np.maximum(s.T, src * .7)
                s.u += src * np.float32(np.sin(t * .23) * .05 * h); s.w += src * np.float32(np.cos(t * .31) * .05 * h)
                s.step(1., buoy=.060 * h, weight=0, cool=.040, eps=.045, burn=.045, soot=.08, expand=.5, ddis=.96, vdamp=.99)
            s.T *= .9 + .1 * top; s.D *= .9 + .1 * top
            if f >= 60: fr.append(shade(s, .10 / h, .17 / h))
            if f % 16 == 0: print(kind, f, round(time.time() - t0), 's', flush=True)
        for i in range(20):                 # ครอสเฟดหัว-ท้ายให้วนเนียน
            a = (i + .5) / 20; fr[i] = fr[i] * a + fr[64 + i] * (1 - a)
        fr = fr[:64]
    A = np.stack(fr); print('max', A.max((0, 1, 2)), 'p99.5', np.percentile(A[..., 1], 99.5)); np.save(out + '.npy', A.astype(np.float16))
    A[..., 0] /= max(A[..., 0].max(), 1e-3); A[..., 1] = np.sqrt(np.clip(A[..., 1] / 6., 0, 1)); atlas = np.zeros((cell * 8, cell * 8, 3), np.uint8)
    e = np.minimum(np.linspace(0, 1, cell), np.linspace(1, 0, cell)); m = np.clip(e / .04, 0, 1); m = (m[:, None] * m[None])[..., None]
    for i, q in enumerate(A):
        if kind == 'torch': q = q[n // 4: n - n // 4]
        im = np.stack([np.asarray(Image.fromarray(q[..., c].T[::-1].astype(np.float32)).resize((cell, cell), Image.BICUBIC)) for c in range(3)], -1)
        atlas[i // 8 * cell:(i // 8 + 1) * cell, i % 8 * cell:(i % 8 + 1) * cell] = (np.clip(im * m, 0, 1) * 255 + .5).astype(np.uint8)
    Image.fromarray(atlas).save(out, lossless=True, method=4); print('saved', out, round(time.time() - t0), 's')
main()
