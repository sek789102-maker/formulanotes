"""สังเคราะห์เสียงทั้งหมดด้วยคณิตศาสตร์ (ไม่มีไฟล์เสียงภายนอก)   ใช้: python3 audio.py <outdir>"""
import sys
import numpy as np, soundfile as sf
from scipy.signal import butter, sosfilt, fftconvolve, sosfiltfilt
from numba import njit
OUT = sys.argv[1]; SR = 44100; rng = np.random.default_rng(8); N = lambda s: int(s * SR); T = lambda s: np.arange(N(s)) / SR
noise = lambda s: rng.normal(size=N(s)); bp = lambda x, a, b, o=2: sosfilt(butter(o, [a, b], 'band', fs=SR, output='sos'), x); lp = lambda x, f, o=2: sosfilt(butter(o, f, 'low', fs=SR, output='sos'), x); hp = lambda x, f, o=2: sosfilt(butter(o, f, 'high', fs=SR, output='sos'), x)
env = lambda t, a, d: np.minimum(t / a, 1) * np.exp(-np.maximum(t - a, 0) / d); ip = lambda s, xs, ys: np.interp(T(s) / s, xs, ys)
@njit
def svf(x, f, q):                          # ฟิลเตอร์ความถี่แปรตามเวลา
    lo = bd = 0.; o = np.empty_like(x)
    for i in range(len(x)): g = 2 * np.sin(np.pi * min(f[i], 9000) / 44100); lo += g * bd; h = x[i] - lo - q * bd; bd += g * h; o[i] = bd
    return o
@njit
def ks(n, d, br, dec, ex):                  # Karplus-Strong สายดีด
    b = ex[:d].copy(); o = np.empty(n); p = 0; l = 0.
    for i in range(n): c = b[p]; o[i] = c; k = b[(p + 1) % d]; l = (c * (1 - br) + k * br); b[p] = l * dec; p = (p + 1) % d
    return o
def ir(s, d, b=5000): x = np.stack([lp(noise(s), b), lp(noise(s), b)], 1) * np.exp(-T(s) / d)[:, None]; return x / np.sqrt((x ** 2).sum(0))
HALL, CAVE = ir(2.6, .55), ir(3.6, .95, 3000)
def rev(x, w, I=HALL): x = x if x.ndim > 1 else np.stack([x, x], 1); y = np.stack([fftconvolve(x[:, c], I[:, c]) for c in (0, 1)], 1); y[:len(x)] = y[:len(x)] * w + x; y[len(x):] *= w; return y
def save(n, x, pk=.9, fade=.03, q=.45, loop=False):
    x = x / np.abs(x).max() * pk
    if not loop: k = N(fade); x[-k:] *= np.linspace(1, 0, k)[:, None] if x.ndim > 1 else np.linspace(1, 0, k)
    x = x.astype(np.float32); f = sf.SoundFile(f'{OUT}/{n}.ogg', 'w', SR, 1 if x.ndim < 2 else 2, format='OGG', subtype='VORBIS', compression_level=1 - q)
    for i in range(0, len(x), 8192): f.write(x[i:i + 8192])          # เขียนทีละก้อน (libsndfile ล่มถ้าเขียนก้อนใหญ่)
    f.close(); print(n, round(len(x) / SR, 1), 's')
mono = lambda x: x.mean(1); trim = lambda x, s: x[:N(s)]
def looped(x, f=.35): k = N(f); w = np.linspace(0, 1, k); y = x[k:].copy(); y[-k:] = y[-k:] * np.sqrt(1 - w) + x[:k] * np.sqrt(w); return y
def roar(s=2.8, base=62, seed=1):
    t = T(s); f0 = base * ip(s, [0, .12, .35, .7, 1], [1.1, 1.75, 1.55, 1.15, .7]) * (1 + .035 * np.sin(2 * np.pi * 5.3 * t) + .05 * lp(noise(s), 22) * 9); ph = np.cumsum(f0) / SR; src = 0
    for m, a in ((1, 1), (1.503, .7), (.5, .9), (2.01, .4)): src = src + a * (2 * ((ph * m) % 1) - 1)
    src = np.tanh(src * 1.4) + noise(s) * .7 * ip(s, [0, .1, .5, 1], [.3, 1, .7, .9]); src *= 1 - .55 * (np.sin(2 * np.pi * np.cumsum(ip(s, [0, .3, 1], [34, 27, 15])) / SR) > .1) * ip(s, [0, .2, 1], [.3, .7, 1.]); o = 0
    for xs, g, q in (([330, 640, 520, 260], 1., .16), ([900, 1450, 1150, 620], .75, .14), ([2300, 2900, 2500, 1700], .35, .12), ([110, 150, 120, 80], 1.1, .5)): o = o + g * svf(src, ip(s, [0, .2, .6, 1], xs), q)
    return np.tanh(o * .8) * ip(s, [0, .05, .16, .6, .85, 1], [0, .5, 1, .85, .3, 0])
def boom(s=3., f=48): t = T(s); b = np.sin(2 * np.pi * np.cumsum(f * (1 + 2.2 * np.exp(-t * 16))) / SR) * np.exp(-t * 2.6); n = svf(noise(s), 90 + 2400 * np.exp(-t * 5), .7) * np.exp(-t * 2.3); c = hp(noise(s), 1500) * np.exp(-t * 26) * .5; cr = lp((rng.random(N(s)) < .0012) * rng.normal(size=N(s)) * 9, 3800) * np.exp(-t * 1.8); return np.tanh((b * 1.5 + n * 1.1 + c + cr * .5) * 1.5)
def thunder(): s = 4.2; t = T(s); o = 0; 
def thunder():
    s = 4.2; t = T(s); o = np.zeros(N(s))
    for d, a in ((0, 1), (.045, .7), (.11, .85), (.2, .5), (.33, .35)): k = N(d); q = hp(noise(s), 700)[:len(o) - k] * np.exp(-t[:len(o) - k] * 24) * a; o[k:] += q
    r = lp(noise(s), 150, 3) * (1 + .8 * lp(noise(s), 5) * 40) * ip(s, [0, .03, .2, 1], [0, 1, .8, 0]) * 7; return np.tanh(o * .9 + r + boom(s, 40) * .6)
def pluck(f, s=1.6, br=.5, dec=.996, seed=0): d = int(SR / f); ex = lp(rng.uniform(-1, 1, d + 4), 5200); x = ks(N(s), d, br, dec, ex); t = T(s); return hp(x, 90) * np.minimum(t * 900, 1)
def taiko(s=1.1, f=62, h=1.): t = T(s); return np.tanh((np.sin(2 * np.pi * np.cumsum(f * (1 + 1.1 * np.exp(-t * 26))) / SR) * np.exp(-t * 5.2) * 1.4 + bp(noise(s), 160, 900) * np.exp(-t * 34) * 1.1 * h) * 1.3)
def flute(f, s, v=1.): t = T(s); vb = 1 + .010 * np.sin(2 * np.pi * 5.2 * t) * np.clip(t * 2.4 - .5, 0, 1); ph = 2 * np.pi * np.cumsum(f * vb * (1 - .05 * np.exp(-t * 32))) / SR; return (np.sin(ph) + .34 * np.sin(2 * ph) + .16 * np.sin(3 * ph) + bp(noise(s), f * .9, min(f * 3.4, 12000)) * .12) * np.minimum(t / .07, 1) * np.minimum((s - t) / .12, 1) * v
def sfx():
    save('roar', trim(rev(roar(), .5, CAVE), 4.)); save('boom', trim(rev(boom(), .3, CAVE), 3.4)); save('thunder', trim(rev(thunder(), .5, CAVE), 5.))
    s = 2.6; t = T(s); br = np.exp(1.1 * lp(noise(s), 9) * 14); x = svf(noise(s), 420 + 260 * np.clip(br, .2, 3), .8) * np.clip(br, .3, 2) + lp(noise(s), 120, 3) * 5 + lp((rng.random(N(s)) < .004) * rng.normal(size=N(s)) * 6, 5000) * .8; save('fire', looped(np.tanh(x * .8)), .8, loop=True)
    s = 3.; t = T(s); x = sum(a * np.sin(2 * np.pi * f * t + 2.4 * np.sin(2 * np.pi * f * .5 * t + np.sin(2 * np.pi * m * t) * 2)) for f, a, m in ((55, 1, .7), (110, .7, 1.1), (165, .4, 1.7), (330, .16, 2.3))) * (.8 + .2 * np.sin(2 * np.pi * 7 * t)) + bp(noise(s), 2400, 7000) * .25 * (1 + .7 * np.sin(2 * np.pi * 11 * t)) + lp((rng.random(N(s)) < .003) * rng.normal(size=N(s)) * 5, 8000) * .6; save('charge', looped(np.tanh(x * .7)), .7, loop=True)
    s = 2.4; t = T(s); ph = np.cumsum(82 * (1 + .012 * np.sin(2 * np.pi * 9 * t))) / SR; x = np.tanh(sum((2 * ((ph * m) % 1) - 1) * a for m, a in ((1, 1), (1.007, 1), (2.01, .6), (.5, .8)))) ; x = svf(x, 700 + 420 * np.sin(2 * np.pi * 13 * t), .35) + bp(noise(s), 500, 3800) * .9 * (.8 + .2 * np.sin(2 * np.pi * 31 * t)); save('beam', looped(np.tanh(x)), .8, loop=True)
    s = .55; t = T(s); x = svf(noise(s), 3200 * np.exp(-t * 7) + 300, .35) * env(t, .012, .13) + np.sin(2 * np.pi * np.cumsum(620 * np.exp(-t * 9) + 120) / SR) * env(t, .004, .12) * .9; save('palm', trim(rev(x, .25), .9), .85)
    s = .5; t = T(s); x = np.sin(2 * np.pi * np.cumsum(170 * np.exp(-t * 18) + 48) / SR) * np.exp(-t * 11) * 1.2 + bp(noise(s), 700, 6000) * np.exp(-t * 30) + np.sin(2 * np.pi * 1180 * t) * np.exp(-t * 22) * .25; save('hit', trim(rev(np.tanh(x * 1.6), .2), .8), .85)
    s = .9; t = T(s); save('whoosh', mono(trim(rev(svf(noise(s), 300 + 1700 * np.exp(-((t - .28) / .15) ** 2), .4) * np.exp(-((t - .30) / .17) ** 2), .15), 1.)), .8)
    s = .16; t = T(s); save('step', (lp(noise(s), 700) * np.exp(-t * 46) * 2 + bp(noise(s), 1500, 5000) * np.exp(-t * 85) * .4), .55); s = .3; t = T(s); save('ui', np.sin(2 * np.pi * 880 * t) * np.exp(-t * 34) + np.sin(2 * np.pi * 1320 * t) * np.exp(-t * 46) * .6, .5)
    s = 3.6; t = T(s); x = sum(a * np.sin(2 * np.pi * 98 * m * t + p) * np.exp(-t * d) for m, a, d, p in ((1, 1, .8, 0), (1.52, .6, 1.2, 1), (2.03, .7, 1.1, 2), (2.74, .5, 1.7, 0), (3.61, .4, 2.3, 1), (4.9, .3, 3.2, 2), (6.4, .22, 4.6, 0))) * np.minimum(t * 160, 1) + bp(noise(s), 800, 5000) * np.exp(-t * 9) * .3; save('gong', trim(rev(x, .35), 4.4), .85)
    s = 1.5; t = T(s); q = roar(1.5, 150); x = svf(noise(s), 900 + 1500 * np.exp(-t * 2.2), .15) * env(t, .06, .4) * .9 + q * .5; save('ghost', trim(rev(x[::-1] * .0 + x, .7, CAVE), 2.4), .75)
    s = .5; t = T(s); save('hurt', np.tanh(bp(noise(s), 180, 1400) * np.exp(-t * 14) * 2 + np.sin(2 * np.pi * np.cumsum(110 * np.exp(-t * 7) + 40) / SR) * np.exp(-t * 9)), .8)
    s = 4.6; t = T(s); up = np.clip(t / 3.4, 0, 1); x = 0
    for k, f in enumerate((55, 82.4, 110, 164.8, 220, 329.6, 440)): x = x + np.sin(2 * np.pi * np.cumsum(f * (1 + up ** 2 * 1.0) * (1 + .004 * np.sin(2 * np.pi * (4 + k) * t))) / SR + k) * np.clip(up * 3 - k * .3, 0, 1) / (1 + k * .35)
    x = x * .6 + svf(noise(s), 200 + 6200 * up ** 2.4, .3) * up ** 1.6 * .9; x *= np.where(t < 3.4, .25 + .75 * up, np.exp(-(t - 3.4) * 5)); y = np.zeros(N(6.4)); y[:len(x)] += x; b = boom(3., 38); y[N(3.4):N(3.4) + len(b)] += b * 1.5; save('transform', trim(rev(np.tanh(y), .45, CAVE), 7.), .92)
    s = 1.2; t = T(s); x = sum(np.sin(2 * np.pi * f * np.maximum(t - d, 0)) * np.exp(-np.maximum(t - d, 0) * 5) * (t > d) for d, f in ((0, 659), (.09, 784), (.18, 988), (.27, 1318))); save('orb', trim(rev(x, .4), 1.6), .55)
A4 = 220.; P = [0, 3, 5, 7, 10]; nt = lambda k: A4 * 2 ** ((P[k % 5] + 12 * (k // 5)) / 12)
def music(name, bpm, bars, war):
    b = 60 / bpm; L = N(b * 4 * bars); M = np.zeros((L + N(4), 2)); R = np.random.default_rng(21 if war else 5)
    def put(x, at, g=1., pan=0.): i = N(at); x = x[:len(M) - i]; M[i:i + len(x), 0] += x * g * (1 - max(pan, 0)); M[i:i + len(x), 1] += x * g * (1 + min(pan, 0))
    ch = [[0, 7, 12], [-4, 3, 8], [-2, 5, 10], [0, 7, 15]] if war else [[0, 7, 12], [5, 12, 17], [-4, 3, 8], [-2, 5, 10]]; k = 5; mot = [[0, 2, 1, 3], [2, 4, 3, 1], [3, 2, 0, 1], [4, 3, 2, 0]]
    for q in range(bars):
        t0 = q * 4 * b; c = ch[(q // (1 if war else 2)) % 4]; s = b * (4 if war else 8) + .6
        if war or q % 2 == 0:
            t = T(s)
            for j, n in enumerate(c): f = A4 / 2 * 2 ** (n / 12); put(lp(sum(2 * ((f * d * t + j * .3) % 1) - 1 for d in (.997, 1.004)), 620 if war else 480) * np.minimum(t / .5, 1) * np.minimum((s - t) / .6, 1), t0, .050 if war else .060, (j - 1) * .4)
            put(np.sin(2 * np.pi * A4 / 4 * 2 ** (c[0] / 12) * t) * np.minimum(t / .1, 1) * np.minimum((s - t) / .5, 1), t0, .17)
        if war:
            for h, g in ((0, 1), (.75, .55), (1.5, .8), (2, .95), (2.75, .5), (3, .7), (3.25, .45), (3.5, .75)): put(taiko(f=58 + 9 * (h % 1 > 0)), t0 + h * b, .52 * g, R.uniform(-.3, .3))
            for e in range(16): put(bp(noise(.09), 5000, 11000) * np.exp(-T(.09) * 60), t0 + e * b / 4, .10 * (1.3 if e % 4 == 2 else .7), .3)
            if q % 4 == 3: [put(taiko(.5, 96, 1.6), t0 + (3 + e / 6) * b, .2 + .05 * e, e * .1 - .3) for e in range(6)]
            for e in range(8): n = c[[0, 1, 2, 1, 0, 2, 1, 2][e]] + 12; put(pluck(A4 * 2 ** (n / 12) / 1, .7, .45, .990), t0 + e * b / 2, .17, -.35)
            if q % 8 >= 4 or q >= bars // 2:
                m = mot[(q // 2) % 4]; [put(pluck(nt(k + m[e] + (2 if q % 2 else 0)), 1.4), t0 + (e + (.5 if e == 3 else 0)) * b, .34, .3) for e in range(4)]; put(flute(nt(k + 5 + m[0]) , b * 1.9, 1), t0, .055, .2) if q % 2 == 0 else put(flute(nt(k + 5 + m[2]), b * 2.8, 1), t0 + b, .055, .2)
        else:
            if q % 2 == 0: put(taiko(1.4, 52, .3), t0, .28)
            for e in range(6): (R.random() < .8) and put(pluck(nt(k - 5 + (e * 2 + q) % 9 + 1), 2.4), t0 + e * b * .66 + R.uniform(0, .02), .22, R.uniform(-.6, .6))
            if q % 4 == 2: [put(pluck(nt(k + e), 1.8), t0 + 3 * b + e * .055, .11, -.6 + e * .12) for e in range(9)]
            if q >= 4 and q % 4 < 3: f = [7, 6, 4][q % 4] + (q // 4) % 2; put(flute(nt(k + f - 2), b * 3.4), t0 + b * .5, .085, .15)
    w = rev(M, .36, HALL)[:L + N(3)]; w[:N(3)] += w[L:L + N(3)]; w = w[:L]; save(name, np.tanh(w * 1.15), .8, q=.3, loop=True)
sfx(); music('calm', 76, 16, False); music('war', 132, 24, True)
