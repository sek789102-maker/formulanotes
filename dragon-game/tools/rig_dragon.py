"""
แปลง ChineseDragon_Smooth.glb (โมเดลนิ่ง ขดอยู่ ไม่มีกระดูก) ให้เป็นมังกรที่มีกระดูกและบินได้
  1. ลำตัวเป็นท่อ 300 วง  -> จุดกึ่งกลางของแต่ละวง = แนวกระดูกสันหลัง
  2. คลี่ให้ตรงตามแกน +Z (หัวอยู่ z>=0, หางอยู่ z<0) ครีบ/แผงคอ/เขา ย้ายตามวงที่มันงอก
  3. ใส่น้ำหนักกระดูก: 0=หัว 1=ขากรรไกร 2..=สันหลัง
ใช้: python3 rig_dragon.py <in.glb> <outdir>
"""
import io, sys, os
import numpy as np
from PIL import Image
from glb import G, comps
from meshbin import write, i8n

SRC, OUT = sys.argv[1], sys.argv[2]
SCALE = 0.33                      # มังกรยาว ~48 ม.
NB = 40                           # จำนวนกระดูกสันหลัง
g = G(SRC)
ss = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))

def rings(name, nr):
    M = g.mesh(name); n = len(M['P']) // nr
    R = M['P'].reshape(n, nr, 3)
    keep = [0] + list(range(2, nr))          # จุดที่ 1 ซ้ำกับจุดที่ 0 (รอยต่อ UV)
    C = R[:, keep].mean(1)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(C, axis=0), axis=1))]
    t = -np.gradient(C, s, axis=0)           # ชี้ไปทางหัว
    t /= np.linalg.norm(t, axis=1, keepdims=True)
    up = R[:, 0] - C                         # u=0 คือสันหลัง
    up -= t * (up * t).sum(1, keepdims=True); up /= np.linalg.norm(up, axis=1, keepdims=True)
    x = np.cross(up, t)
    return M, R, C, s, np.stack([x, up, t], 1)       # F[i] @ v  = พิกัดในกรอบของวง i

def head_frame(eyeA, eyeB, C0, snout):
    up = np.array([0, 1., 0]); lat = eyeB - eyeA; lat[1] = 0; lat /= np.linalg.norm(lat)
    f = np.cross(lat, up); f *= np.sign(f @ (snout - C0))
    return np.stack([np.cross(up, f), up, f])

def spine_weights(z, L, nb, jaw=None, first=2):
    """B-spline กำลังสอง 3 กระดูก + ไล่เข้าหากระดูกหัวช่วงคอ"""
    d = L / (nb - 1); u = np.clip(-z / d, 0, nb - 1)
    i = np.clip(np.round(u), 1, nb - 2); f = u - i
    w = np.stack([.5 * (.5 - f) ** 2, .75 - f * f, .5 * (.5 + f) ** 2], 1); w = np.clip(w, 0, 1)
    J = np.stack([i - 1, i, i + 1], 1).astype(int) + first
    h = ss(-1.6 * d, .1 * d, z)[:, None]
    J = np.c_[J, np.zeros(len(z), int)]; W = np.c_[w * (1 - h), h]
    if jaw is not None:                      # หัวล้วน: [หัว, ขากรรไกร]
        m = h[:, 0] > .999
        J[m] = [0, 1, 2, 2]; W[m] = np.c_[1 - jaw[m], jaw[m], 0 * jaw[m], 0 * jaw[m]]
    W /= W.sum(1, keepdims=True)
    return J, W

def q8(W):
    q = np.floor(W * 255 + .5).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
    return q

def build(cfg):
    M, R, C, s, F = rings(cfg['body'], cfg['nr'])
    hm = g.mesh(cfg['head']); hh = g.mesh(cfg['horns']); _, hl = comps(hh['P'], hh['I'])
    cen = [hh['P'][hl == k].mean(0) for k in range(hl.max() + 1)]
    ey = [k for k in range(hl.max() + 1) if abs(hh['UV'][hl == k, 0].mean() - .844) < .01]
    HF = head_frame(cen[ey[0]], cen[ey[1]], C[0], hm['P'][hm['P'][:, 1].argsort()[:200]].mean(0))
    print(cfg['body'], 'len', s[-1].round(1), 'head frame', HF.round(2).tolist(), 'T0', F[0, 2].round(2))
    toH = lambda p: (p - C[0]) @ HF.T
    k = cfg['k']                             # สเกลหัวเล็กให้เทียบกับค่าหัวใหญ่
    zh, yh = 1.35 * k, -1.05 * k
    def jaw(q):
        dz, dy = q[:, 2] - zh, q[:, 1] - yh; a = np.degrees(np.arctan2(dy, dz)); r = np.hypot(dz, dy)
        a = np.where(a > 150, a - 360, a)
        return (1 - ss(-26, -13, a)) * ss(-135, -85, a) * ss(.1 * k, 1.2 * k, r)
    out = []
    # ---------- ลำตัว
    L = s[-1]
    off = np.einsum('nij,nkj->nki', F, R - C[:, None])
    Nn = np.einsum('nij,nkj->nki', F, M['N'].reshape(R.shape)); off[:, :, 2] -= s[:, None]
    P, N, UV, I = off.reshape(-1, 3), Nn.reshape(-1, 3), M['UV'], M['I']
    if cfg.get('extend'):                    # มังกรน้อยมีแค่ครึ่งตัว (หางจมเมฆ) -> ต่อตัวให้ครบ
        L, n = cfg['extend'], 90; nr = cfg['nr']; base = off[10].copy(); base[:, 2] += s[10]; nb = Nn[10]
        t = np.linspace(0, 1, n); rad = np.interp(t, [0, .12, .35, .7, .93, 1], [.86, 1, 1.05, .72, .28, .05])
        P = np.stack([np.c_[base[:, :2] * r, np.full(nr, -L * a)] for r, a in zip(rad, t)]).reshape(-1, 3)
        N = np.tile(nb, (n, 1)); N[:, 2] = 0
        dv = (M['UV'][-1, 1] - M['UV'][0, 1]) / s[-1]
        UV = np.stack([np.c_[M['UV'][:nr, 0], np.full(nr, 1 + dv * L * a)] for a in t]).reshape(-1, 2)
        o = list([0]) + list(range(2, nr)) + [1]; I = []
        for a in range(n - 1):
            for b in range(nr - 1):
                p, q = a * nr + o[b], a * nr + o[b + 1]; I += [[p, q, p + nr], [q, q + nr, p + nr]]
        I = np.array(I)
        fn = np.cross(P[I[:, 1]] - P[I[:, 0]], P[I[:, 2]] - P[I[:, 0]])
        if (fn * N[I[:, 0]]).sum() < 0: I = I[:, ::-1]
    def add(name, P, N, UV, I, jw, flex, W=None, bindz=None):
        J, W = spine_weights(P[:, 2] if bindz is None else bindz, L, NB, jw)
        out.append(dict(name=name, attrs=dict(position=(P * SCALE, 'f4', False), normal=(i8n(N), 'i1', True), uv=(UV, 'f4', False),
            skinIndex=(J, 'u1', False), skinWeight=(q8(W), 'u1', True),
            aux=(np.c_[np.clip(flex, 0, 1) * 255, np.clip((P[:, 2] + L) / (L + 10 * k), 0, 1) * 255, P[:, 0] * 0, P[:, 0] * 0], 'u1', True), index=(I.ravel(), 'u2', False))))
    add('body', P, N, UV, I, None, np.zeros(len(P)))
    # ---------- หัว
    q = toH(hm['P']); add('head', q, hm['N'] @ HF.T, hm['UV'], hm['I'], jaw(q), np.zeros(len(q)), bindz=np.maximum(q[:, 2], .2 * L / NB) if 1 else None)
    # ---------- ชิ้นส่วนที่ใช้พาเลตต์เดียวกัน: เขา ฟัน ตา หนวด แผงคอ ครีบ
    PP, NN, UU, II, JJ, FX, BZ, EYE = [], [], [], [], [], [], [], []
    base = 0
    def part(P, N, UV, I, jw, flex, bz, eye=0):
        nonlocal base
        PP.append(P); NN.append(N); UU.append(UV); II.append(I + base); JJ.append(jw); FX.append(flex); BZ.append(bz); EYE.append(np.full(len(P), eye)); base += len(P)
    def split(M):
        c, l = comps(M['P'], M['I'])
        for kk in range(c):
            m = l == kk; idx = np.cumsum(m) - 1; tri = m[M['I'][:, 0]]
            yield M['P'][m], M['N'][m], M['UV'][m], idx[M['I'][tri]]
    for P, N, UV, I in split(hh):
        q = toH(P); u = UV[:, 0].mean(); c = q.mean(0)
        tongue, whisk, eye = abs(u - .719) < .01, abs(u - .594) < .01, abs(u - .844) < .01
        jw = jaw(c[None])[0]; jw = 1. if tongue else (0. if whisk or eye or abs(u - .531) < .01 else float(jw > .5))
        fl = np.zeros(len(q))
        if whisk:
            root = q[(np.abs(q[:, 0]) + np.abs(q[:, 1])).argmin()]; d = np.linalg.norm(q - root, axis=1); fl = (d / d.max()) ** 1.3
        part(q, N @ HF.T, UV, I, np.full(len(q), jw), fl, np.full(len(q), 1.), eye)
    def fins(M, sc=1., place=None):
        for P, N, UV, I in split(M):
            D = np.linalg.norm(P[:, None] - C[None], axis=2)
            ri = int(D.min(0).argmin()); hd = toH(P)
            root_h = hd[np.argsort(np.linalg.norm(hd, axis=1))[:max(4, len(P) // 10)]].mean(0)
            v = UV[:, 1]; lo = D[np.arange(len(P)), ri][v < np.median(v)].mean(); hi = D[np.arange(len(P)), ri][v > np.median(v)].mean()
            fl = (v - v.min()) / np.ptp(v); fl = fl if hi > lo else 1 - fl
            root = P[fl < .15].mean(0); hr = toH(root[None])[0]
            if hr[2] > -2.5 * k and np.linalg.norm(hr) < 9 * k and M is not FM:      # งอกจากหัว
                part(hd, N @ HF.T, UV, I, np.full(len(P), float(jaw(hr[None])[0] > .45)), fl ** 1.5, np.full(len(P), 1.))
            else:
                q = (P - C[ri]) @ F[ri].T; q[:, 2] -= s[ri]
                part(q, N @ F[ri].T, UV, I, np.zeros(len(P)), fl ** 1.5, np.full(len(P), -s[ri]))
    FM = g.mesh('Fins')
    fins(g.mesh(cfg['mane']))
    if not cfg.get('extend'):
        fins(FM)
    else:                                    # ครีบ+พู่หางของมังกรใหญ่ ย่อส่วนมาวางบนมังกรน้อย
        BM, BR, BC, Bs, BF = rings('Body', 31); fs = list(split(FM)); n = 26
        def put(P, N, UV, I, ri, sc, z):
            q = (P - BC[ri]) @ BF[ri].T * sc; q[:, 2] += z
            v = UV[:, 1]; fl = (v - v.min()) / np.ptp(v); dd = np.linalg.norm(q[:, :2], axis=1)
            fl = fl if dd[v > np.median(v)].mean() > dd[v < np.median(v)].mean() else 1 - fl
            part(q, N @ BF[ri].T, UV, I, np.zeros(len(P)), fl ** 1.5, np.full(len(P), z))
        near = lambda P: int(np.linalg.norm(P[:, None] - BC[None], axis=2).min(0).argmin())
        small = [f for f in fs if len(f[0]) < 60]; big = [f for f in fs if len(f[0]) > 60]
        for a in range(n):
            f = small[8 + a * 2]; ri = near(f[0]); t = .06 + .88 * a / n
            br = np.linalg.norm(BR[ri] - BC[ri], axis=1).mean()
            put(*f, ri, np.interp(t, [0, .12, .35, .7, .93, 1], [.86, 1, 1.05, .72, .28, .05]) * 1.09 / br, -L * t)
        for f in big: put(*f, 297, .36, -L * .985)
    P = np.concatenate(PP); add('parts', P, np.concatenate(NN), np.concatenate(UU), np.concatenate(II), np.concatenate(JJ), np.concatenate(FX), bindz=np.concatenate(BZ))
    ax = out[-1]['attrs']['aux'][0]; ax[:, 2] = np.concatenate(EYE) * 255
    # ท่าขดต้นฉบับ (ไว้ใช้หน้าแรกของเกม)
    sb = np.linspace(0, s[-1], NB); coil = []
    for a in sb:
        i = int(np.clip(np.searchsorted(s, a), 1, len(s) - 1)); f = (a - s[i - 1]) / (s[i] - s[i - 1])
        coil.append(np.r_[(C[i - 1] * (1 - f) + C[i] * f) * SCALE, F[i].ravel()].round(4).tolist())
    ex = dict(length=float(L * SCALE), nb=NB, jaw=[0, yh * SCALE, zh * SCALE], coil=coil, headRest=np.r_[C[0] * SCALE, HF.ravel()].round(4).tolist(),
        mouth=[0, -2.0 * k * SCALE, 6.6 * k * SCALE], eyes=[(toH(cen[e][None])[0] * SCALE).round(3).tolist() for e in ey])
    write(f"{OUT}/{cfg['out']}", out, ex)

os.makedirs(OUT, exist_ok=True)
build(dict(body='Body', nr=31, head='Head', horns='HornsTeethEyes', mane='Mane', k=1., out='dragon.bin'))
build(dict(body='SmallBody', nr=21, head='SmallHead', horns='SmallHorns', mane='SmallMane', k=.46, out='drake.bin', extend=46.))

# ---------- แท่นเมฆ + เปลวไฟจากโมเดลเดิม
import fast_simplification
def simp(M, r):
    P, I = M['P'], M['I']
    U, w = np.unique(np.round(P, 4), axis=0, return_inverse=True); w = w.ravel(); J = w[I]; J = J[(J[:, 0] != J[:, 1]) & (J[:, 1] != J[:, 2]) & (J[:, 0] != J[:, 2])]
    V, T = fast_simplification.simplify(U.astype(np.float32), J.astype(np.int32), r); return V, T
from scipy.spatial import cKDTree
def nrm(V, T):
    n = np.zeros_like(V); fn = np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])
    for a in range(3): np.add.at(n, T[:, a], fn)
    return n
ped = []
Vs, Ts, o = [], [], 0
for n in ('CloudsBack', 'CloudsFront'):
    V, T = simp(g.mesh(n), .72); Vs.append(V); Ts.append(T + o); o += len(V)
V, T = np.concatenate(Vs), np.concatenate(Ts)
ped.append(dict(name='clouds', attrs=dict(position=(V * SCALE, 'f4', False), normal=(i8n(nrm(V, T)), 'i1', True), index=(T.ravel(), 'u2', False))))
F = g.mesh('Flames')
ped.append(dict(name='curls', attrs=dict(position=(F['P'] * SCALE, 'f4', False), normal=(i8n(F['N']), 'i1', True), uv=(F['UV'], 'f4', False), index=(F['I'].ravel(), 'u2', False))))
write(f'{OUT}/pedestal.bin', ped)

names = {}
for i in range(len(g.j['images'])):
    n, b = g.image(i); im = Image.open(io.BytesIO(b)).convert('RGB')
    if n in ('Matte_roughness',) or n.startswith('Clouds'): continue
    f = f'{OUT}/{n.lower()}.webp'; im.save(f, quality=93 if 'normal' in n else 90, method=6); print(f, im.size, os.path.getsize(f) // 1024, 'KB')
