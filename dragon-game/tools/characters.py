"""ปั้นจอมยุทธ์ + ภูตเงา ด้วย SDF แล้วใส่กระดูก  ใช้: python3 characters.py <outdir>"""
import sys
from sdf import *
from meshbin import write, i8n
from concurrent.futures import ProcessPoolExecutor
OUT = sys.argv[1]
# ---------------------------------------------------------------- โครงกระดูก (ท่า A)
B = {}; order = []
def bone(n, par, p): B[n] = V(*p); order.append((n, par))
bone('hips', None, (0, .98, 0)); bone('spine', 'hips', (0, 1.12, 0)); bone('chest', 'spine', (0, 1.29, -.005)); bone('neck', 'chest', (0, 1.49, -.015)); bone('head', 'neck', (0, 1.575, .0))
D = V(.62, -.785, 0); 
for s, S in ((1, 'L'), (-1, 'R')):
    d = D * V(s, 1, 1); a = V(.185 * s, 1.425, -.01)
    bone('arm' + S, 'chest', a); bone('fore' + S, 'arm' + S, a + d * .275); bone('hand' + S, 'fore' + S, a + d * .525)
    bone('thigh' + S, 'hips', (.095 * s, .93, 0)); bone('shin' + S, 'thigh' + S, (.105 * s, .50, .01)); bone('foot' + S, 'shin' + S, (.112 * s, .085, -.015))
for i in range(4): bone(f'hair{i}', 'head' if i == 0 else f'hair{i - 1}', (0, 1.76 - i * .185 - (i > 0) * .02, -.13 - .02 * min(i, 1) - .012 * i))
for q, x, z in (('FL', .10, .11), ('FR', -.10, .11), ('BL', .10, -.12), ('BR', -.10, -.12)):
    for i in range(3): bone(f'sk{q}{i}', 'hips' if i == 0 else f'sk{q}{i - 1}', (x * (1 + .42 * i), .99 - i * .27, z * (1 + .42 * i)))
for S, x in (('L', .055), ('R', -.03)):
    for i in range(3): bone(f'rib{S}{i}', 'hips' if i == 0 else f'rib{S}{i - 1}', (x, 1.02 - .22 * i, .135 + .05 * i))
ID = {n: i for i, (n, _) in enumerate(order)}
END = {'hips': 'spine', 'spine': 'chest', 'chest': 'neck', 'neck': 'head', 'armL': 'foreL', 'foreL': 'handL', 'armR': 'foreR', 'foreR': 'handR', 'thighL': 'shinL', 'shinL': 'footL', 'thighR': 'shinR', 'shinR': 'footR'}
def tip(n):
    if n in END: return B[END[n]]
    p = B[n]
    if n == 'head': return p + V(0, .2, 0)
    if n[:4] == 'hand': return p + D * V(np.sign(p[0]), 1, 1) * .16
    if n[:4] == 'foot': return p + V(0, -.04, .15)
    if n[:-1] in ('hair',) or n[:2] == 'sk' or n[:3] == 'rib':
        m = n[:-1] + str(int(n[-1]) + 1)
        return B[m] if m in B else p + (p - B[n[:-1] + str(int(n[-1]) - 1)])
    return p
def weights(v, bones, pw=5.):
    d = np.stack([np.maximum(cap(v, B[b], tip(b) + 1e-4, 0.), .004) for b in bones], 1); w = (d.min(1, keepdims=True) / d) ** pw
    k = np.argsort(-w, 1)[:, :4]; ww = np.take_along_axis(w, k, 1); ids = np.array([ID[b] for b in bones])[k]
    if ww.shape[1] < 4: p = 4 - ww.shape[1]; ww = np.c_[ww, np.zeros((len(v), p))]; ids = np.c_[ids, np.zeros((len(v), p), int)]
    ww /= ww.sum(1, keepdims=True); return ids, ww
X = lambda p: np.stack([np.abs(p[..., 0]), p[..., 1], p[..., 2]], -1)
hexc = lambda h: V(*[(int(h[i:i + 2], 16) / 255) ** 2.2 for i in (0, 2, 4)])
SKIN, HAIR, WHITE, AZURE, NAVY, GOLD, BOOT, JADE, RED = map(hexc, ('e8b795', '17141a', 'ece8df', '1f6f94', '16324f', 'd9a441', '22252e', '4fc79a', 'b3202a'))
def mix(c, col, m): return c * (1 - m[:, None]) + col * m[:, None]
def paint(v, col): return np.tile(col, (len(v), 1))
# ---------------------------------------------------------------- ชิ้นส่วน
def f_head(p):
    q = X(p); d = ell(p, V(0, 1.68, .005), V(.078, .105, .098)); d = smin(d, ell(p, V(0, 1.622, .035), V(.055, .062, .060)), .035); d = smin(d, ell(p, V(0, 1.585, .072), V(.022, .016, .018)), .02)
    d = smin(d, cap(p, V(0, 1.672, .098), V(0, 1.638, .117), .008, .012), .014); d = smin(d, ell(p, V(0, 1.697, .088), V(.055, .010, .014)), .016); d = smax(d, -ell(q, V(.030, 1.676, .108), V(.018, .011, .016)), .012)
    d = smin(d, ell(q, V(.030, 1.675, .083), V(.015, .013, .012)), .004); d = smin(d, ell(p, V(0, 1.611, .092), V(.020, .007, .010)), .006); d = smin(d, ell(q, V(.080, 1.665, -.005), V(.010, .030, .018)), .008)
    return smin(d, cap(p, V(0, 1.44, -.015), V(0, 1.60, -.005), .056, .050), .03)
def c_head(v):
    q = X(v); c = paint(v, SKIN); c = mix(c, HAIR, ss(.005, -.003, np.abs(v[:, 1] - 1.7 - .10 * np.abs(q[:, 0] - .02)) - .004) * ss(.075, .09, v[:, 2]) * ss(.05, .045, np.abs(q[:, 0] - .032) + .02))
    e = ell(q, V(.030, 1.676, .095), V(.0155, .0085, .02)); c = mix(c, V(.9, .9, .88), ss(.002, -.002, e)); c = mix(c, V(.02, .05, .06), ss(.002, -.001, np.hypot(q[:, 0] - .030, v[:, 1] - 1.677) - .0065) * (v[:, 2] > .08)); return mix(c, V(.62, .22, .2), ss(.003, -.003, ell(v, V(0, 1.611, .1), V(.021, .008, .02))) * .8)
def f_hair(p):
    q = X(p); d = ell(p, V(0, 1.703, -.012), V(.094, .108, .108)); d = smax(d, -box(p, V(0, 1.62, .10), (.062, .115, .075), .03), .025); d = smax(d, -(p[..., 1] - 1.60), .03)
    g = np.sin(np.arctan2(p[..., 0], p[..., 1] - 1.76) * 26 + p[..., 2] * 20) * .0016; d = d + g
    d = smin(d, cap(q, V(.074, 1.71, .055), V(.088, 1.50, .062), .013, .004), .02); d = smin(d, cap(q, V(.03, 1.77, .085), V(.066, 1.70, .108), .010, .003), .015)
    d = smin(d, ell(p, V(0, 1.835, -.05), V(.034, .040, .034)), .02)
    for i, (x, w, l) in enumerate(((0, .040, 1.), (.038, .028, .86), (-.038, .028, .9), (.018, .024, 1.1), (-.02, .022, 1.06))):
        a = [V(x * .3, 1.80, -.075), V(x * .8, 1.70, -.150), V(x * 1.1, 1.45, -.172), V(x * 1.5, 1.45 - .33 * l, -.186)]; r = [w * .7, w, w * .92, .004]
        for k in range(3): d = smin(d, cap(p * V(1, 1, 1), a[k], a[k + 1], r[k], r[k + 1]) + np.sin(p[..., 0] * 330) * .0014, .012)
    return d
def f_crown(p): q = p - V(0, 1.818, -.05); r = np.hypot(q[..., 0], q[..., 2]); d = np.maximum(np.abs(r - .034) - .005, np.abs(q[..., 1]) - .013 - .012 * ss(.0, .04, q[..., 2])); return np.minimum(d - .002, cap(p, V(-.062, 1.823, -.05), V(.062, 1.823, -.05), .0042))
def torso(p, g=0.):
    d = ell(p, V(0, 1.33, -.005), V(.172 + g, .185 + g, .112 + g)); d = smin(d, ell(p, V(0, 1.12, 0), V(.135 + g, .17, .100 + g)), .07); d = smin(d, ell(p, V(0, .985, 0), V(.150 + g, .11, .112 + g)), .06)
    return smin(d, cap(X(p), V(.06, 1.44, -.01), V(.175, 1.425, -.01), .062 + g, .064 + g), .05)
def f_robe(p):
    d = torso(p, .012); fold = np.sin(p[..., 1] * 46 + np.abs(p[..., 0]) * 30 + p[..., 0] * 9) * .0028 * ss(1.38, 1.18, p[..., 1]) ; d = d + fold
    n = cap(p, V(0, 1.40, -.02), V(0, 1.7, .0), .064, .07); d = smax(d, -n, .01); v = np.abs(np.abs(p[..., 0] + .012) - (p[..., 1] - 1.235) * .34) - .015
    d = np.where((p[..., 2] > 0) & (p[..., 1] > 1.2), d - .008 * ss(.006, -.004, v) , d); d = smax(d, -(p[..., 1] - .955), .01)
    return smin(d, smax(np.abs(n - .010) - .006, np.maximum(p[..., 1] - 1.535 - .3 * -p[..., 2] * (p[..., 2] < 0), 1.40 - p[..., 1]), .006), .012)
def c_robe(v):
    c = paint(v, AZURE); vv = np.abs(v[:, 0] + .012) - (v[:, 1] - 1.235) * .34; f = (v[:, 2] > 0) & (v[:, 1] > 1.2); c = mix(c, WHITE, ss(.0, -.006, vv) * f); c = mix(c, GOLD, ss(.017, .011, np.abs(vv)) * f)
    b = np.hypot(v[:, 0], (v[:, 1] - 1.31)) ; m = (v[:, 2] < -.03) * (np.abs(np.abs(b - .075) - .010) < .0035); m = np.maximum(m, (v[:, 2] < -.03) * (np.abs(b - .048 - .012 * np.sin(np.arctan2(v[:, 0], v[:, 1] - 1.31) * 3 + b * 40)) < .006)); c = mix(c, GOLD, m.astype(float))
    return mix(c, GOLD, ss(.007, .003, np.abs(v[:, 1] - 1.525 + .3 * v[:, 2] * (v[:, 2] < 0))) * (np.hypot(v[:, 0], v[:, 2]) < .1))
def f_belt(p):
    r = np.sqrt((p[..., 0] / .158) ** 2 + (p[..., 2] / .122) ** 2); d = np.maximum((r - 1) * .13, np.abs(p[..., 1] - 1.035) - .042) - .006 + np.sin(p[..., 1] * 190 + p[..., 0] * 14) * .0015; d = smax(d, -(r - .86) * .13, .004)
    d = smin(d, ell(p, V(.0, 1.035, .132), V(.030, .030, .012)), .006); return smin(d, box(rot(p, V(.05, .93, .137), 'z', 6), V(.05, .93, .137), (.016, .026, .005), .004), .004)
def c_belt(v): c = paint(v, NAVY); c = mix(c, GOLD, ss(.005, .002, np.abs(np.abs(v[:, 1] - 1.035) - .040))); c = mix(c, GOLD, (np.hypot(v[:, 0], v[:, 1] - 1.035) < .031) * (v[:, 2] > .1) * 1.); return mix(c, JADE, ((np.hypot(v[:, 0], v[:, 1] - 1.035) < .017) | (v[:, 1] < .965)) * (v[:, 2] > .1) * 1.)
def f_skirt(p, long=1.):
    y = p[..., 1]; t = np.clip((1.03 - y) / .72, 0, 1); a = np.arctan2(p[..., 0], p[..., 2]); r = np.sqrt((p[..., 0]) ** 2 + (p[..., 2] * 1.16) ** 2)
    R = .140 + .175 * t ** .85 + np.sin(a * 11 + np.sin(a * 3) * 1.5) * .020 * t + np.sin(a * 23) * .006 * t; d = (np.abs(r - R) - .0065) * .8; bot = .34 - .10 * ss(.4, -1., np.cos(a)); d = smax(d, bot - y, .006); d = smax(d, y - 1.05, .006)
    slit = np.minimum(np.abs(np.abs(a) - 1.62) * r - .055 * t ** 1.3 * ss(.1, .35, t), np.where(np.abs(a) < .8, np.abs(a) * r - .06 * t ** 1.2 * ss(.12, .4, t), 9)); return smax(d, -slit, .006)
def c_skirt(v):
    a = np.arctan2(v[:, 0], v[:, 2]); y = v[:, 1]; bot = .34 - .10 * ss(.4, -1., np.cos(a)); t = np.clip((1.03 - y) / .72, 0, 1); c = paint(v, AZURE); c = mix(c, NAVY, ss(.30, .0, y - bot) * .75); c = mix(c, WHITE, (np.sin(a * 11 + np.sin(a * 3) * 1.5) < -.55) * .25)
    c = mix(c, GOLD, ss(.008, .004, np.abs(y - bot - .035 - .008 * np.sin(a * 40)))); return mix(c, GOLD, ss(.022, .016, y - bot))
def f_sleeve(p):
    d = D; a = B['armL']; q = p - a; h = q @ d; r3 = q - h[..., None] * d; e = V(d[1], -d[0], 0); y = r3 @ -e; z = r3[..., 2]; drop = .10 * ss(.22, .55, h); r = np.hypot((y * 1. + drop * .55) / (1 + 1.25 * ss(.18, .55, h)), z / (1 + .30 * ss(.18, .55, h)))
    R = .062 + .004 * np.sin(h * 75 + z * 25) * ss(.0, .1, h) + .010 * ss(.3, .5, h); o = (r - R) * .75; o = smax(o, h - .505, .006); o = smax(o, -(h + .04), .02); return smax(o, -np.maximum((r - R + .010) * .75, .30 - h), .006)
def c_sleeve(v): h = (v - B['armL']) @ D; c = paint(v, WHITE); c = mix(c, AZURE, ss(.20, .19, h)); c = mix(c, GOLD, ss(.010, .006, np.abs(h - .195))); return mix(c, GOLD, ss(.478, .484, h))
def f_hand(p):
    w = B['handL']; e = V(D[1], -D[0], 0) * -1; Z = V(0, 0, 1); d = cap(p, B['foreL'] + D * .02, w, .040, .029); d = smin(d, ell(p, w + D * .055, V(.030, .046, .038)), .02)
    for i, z in enumerate((-.027, -.009, .009, .027)):
        l = (.062, .074, .078, .066)[i]; k = w + D * .088 + Z * z; m = k + D * l * .5 + e * -.004; d = smin(d, smin(cap(p, k, m, .0098, .0090), cap(p, m, m + D * l * .5 + e * -.012, .0088, .0068), .004), .006)
    k = w + D * .035 + Z * .034; return smin(d, smin(cap(p, k, k + D * .032 + Z * .026, .012, .0105), cap(p, k + D * .032 + Z * .026, k + D * .068 + Z * .030, .0105, .008), .005), .008)
def c_hand(v): h = (v - B['handL']) @ D; c = paint(v, SKIN); c = mix(c, NAVY, ss(-.004, -.010, h)); return mix(c, GOLD, ss(.008, .005, np.abs(h + .016)))
def f_leg(p):
    h, k, a = B['thighL'], B['shinL'], B['footL']; d = cap(p, h, k, .074, .064); d = smin(d, cap(p, k, V(.108, .33, -.005), .070, .068), .04) + np.sin(p[..., 1] * 60 + p[..., 0] * 40) * .0025; b = cap(p, V(.108, .36, -.004), a, .058, .043)
    b = smin(b, ell(p, V(.113, .052, .045), V(.043, .046, .115)), .03); b = smin(b, ell(p, V(.114, .068, .150), V(.028, .032, .040)), .02); b = smax(b, .004 - p[..., 1], .008); b = np.minimum(b, np.maximum(np.abs(ln((p - V(.108, .36, 0)) * V(1, 0, 1)) - .066) - .006, np.abs(p[..., 1] - .355) - .016) - .003)
    return np.minimum(smax(d, .33 - p[..., 1], .01), b)
def c_leg(v): c = paint(v, WHITE * .8); c = mix(c, BOOT, ss(.342, .336, v[:, 1])); return mix(c, GOLD, ss(.022, .017, np.abs(v[:, 1] - .355)))
def f_rib(p):
    d = 9.
    for x, dx in ((.055, .03), (-.03, -.03)):
        for i in range(3):
            a = V(x + dx * i, 1.02 - .22 * i, .135 + .05 * i); b = V(x + dx * (i + 1), a[1] - .22, a[2] + .05); t = np.clip((a[1] - p[..., 1]) / .22, 0, 1); q = p - (a + (b - a) * t[..., None]); q = np.stack([q[..., 0], np.maximum(p[..., 1] - a[1], 0) + np.maximum(b[1] - p[..., 1], 0), q[..., 2]], -1)
            d = np.minimum(d, ln(np.maximum(np.abs(q) - V(.020 + .004 * i, 0, .0015), 0)) - .003)
    return d
def c_rib(v): c = paint(v, WHITE); return mix(c, RED, ss(.42, .40, v[:, 1]) + ss(.004, .002, np.abs(v[:, 1] - .46)))
def f_wraith(p):                          # ภูตเงา: ผ้าคลุมกลวง ชายขาดวิ่น แขนกระดูก
    y = p[..., 1]; a = np.arctan2(p[..., 0], p[..., 2]); t = np.clip((1.62 - y) / 1.5, 0, 1); r = np.hypot(p[..., 0], (p[..., 2] + .10 * t * t) * 1.15); R = .13 + .26 * ss(0, .22, t) - .06 * ss(.22, .5, t) + .20 * t ** 2 + (np.sin(a * 7 + y * 3) * .030 + np.sin(a * 15 + 1) * .014) * ss(.12, .7, t); d = (np.abs(r - R) - .012) * .7
    hem = .22 + .16 * np.sin(a * 5 + 1) + .11 * np.sin(a * 11 + 2) + .06 * np.sin(a * 23); d = smax(d, hem - y, .01); d = smax(d, y - 1.60, .02); d = smax(d, -(np.where(p[..., 2] > 0, np.abs(p[..., 0]) - .10 * ss(1.45, .4, y) - .015, 9.)), .01)
    h = ell(p, V(0, 1.72, -.02), V(.170, .215, .195)); h = smin(h, cap(p, V(0, 1.86, -.06), V(0, 1.90, -.26), .09, .012), .08); h = smax(h, -ell(p, V(0, 1.685, .12), V(.120, .165, .205)), .02); d = smin(d, h, .05)
    q = X(p); s, e, w = V(.27, 1.44, .02), V(.46, 1.17, .14), V(.44, 1.13, .44); sl = smin(cap(p * V(1, 1, 1), s * V(1, 1, 1), e, .075, .095), 9, .01) if 0 else cap(q, s, e, .075, .10); sl = smin(sl, cap(q, e, V(.45, 1.145, .30), .095, .12), .03); sl = smax(sl, -cap(q, e + V(0, 0, .06), V(.45, 1.13, .46), .055, .125), .01); d = smin(d, sl, .04)
    b = cap(q, e, w, .022, .017); b = smin(b, ell(q, w + V(0, -.005, .035), V(.036, .018, .045)), .015)
    for x in (-.030, -.010, .010, .030): k = w + V(x, 0, .065); m = k + V(x * .7, .015, .075); b = smin(b, smin(cap(q, k, m, .0085, .0078), cap(q, m, m + V(x * .3, -.055, .085), .0078, .0015), .004), .006)
    return np.minimum(d, b)
def job(a):
    n, args = a; return n, mesh(*args), None
if __name__ == '__main__':
    m = lambda p: V(-1, 1, 1) * p
    parts = {  # ชื่อ: (sdf, สี, ขอบเขต, ความละเอียด, สามเหลี่ยม, กระดูก, สะท้อนซ้ายขวา, โลหะ?)
        'head': (f_head, c_head, ((-.12, 1.42, -.13), (.12, 1.82, .16)), .0042, 2600, ['neck', 'head'], 0), 'hair': (f_hair, lambda v: paint(v, HAIR), ((-.13, 1.05, -.26), (.13, 1.90, .14)), .0048, 3600, ['head', 'hair0', 'hair1', 'hair2', 'hair3'], 0),
        'crown': (f_crown, lambda v: paint(v, GOLD), ((-.08, 1.78, -.11), (.08, 1.87, .01)), .003, 500, ['head'], 0), 'robe': (f_robe, c_robe, ((-.29, .93, -.17), (.29, 1.58, .17)), .0062, 4600, ['hips', 'spine', 'chest', 'neck', 'armL', 'armR'], 0),
        'belt': (f_belt, c_belt, ((-.20, .88, -.16), (.20, 1.10, .17)), .0055, 1300, ['hips', 'spine'], 0), 'skirt': (f_skirt, c_skirt, ((-.40, .20, -.36), (.40, 1.08, .36)), .0072, 5200, ['hips'] + [f'sk{q}{i}' for q in ('FL', 'FR', 'BL', 'BR') for i in range(3)], 0),
        'sleeve': (f_sleeve, c_sleeve, ((.08, .82, -.20), (.66, 1.55, .20)), .0062, 2600, ['armL', 'foreL', 'chest'], 1), 'hand': (f_hand, c_hand, ((.34, .74, -.09), (.70, 1.26, .12)), .0040, 1500, ['foreL', 'handL'], 1),
        'leg': (f_leg, c_leg, ((-.02, -.02, -.12), (.24, 1.0, .22)), .0066, 1900, ['thighL', 'shinL', 'footL'], 1), 'ribbon': (f_rib, c_rib, ((-.16, .30, .10), (.18, 1.05, .33)), .0040, 900, [f'rib{S}{i}' for S in 'LR' for i in range(3)], 0)}
    R = {}
    with ProcessPoolExecutor(3) as ex:
        for n, r, _ in ex.map(job, [(k, (v[0], *v[2], v[3], v[4])) for k, v in parts.items()] + [('wraith', (f_wraith, (-.68, .0, -.62), (.68, 2.02, .72), .0125, 6500))]): R[n] = r
    P, N, C, J, W, I, o = [], [], [], [], [], [], 0; AO_ = []
    for n, (f, c, _, _, _, bn, mir) in parts.items():
        v, g, t = R[n]; col = c(v) * ao(v, g, f, (.012, .03, .06), .8)[:, None]; ids, w = weights(v, bn, 3.2 if n in ('skirt', 'robe') else 5.)
        if n == 'skirt': k = ss(.99, .90, v[:, 1])[:, None]; q = ids == 0; w = np.where(q, w * (1 - k) + 1e-6, w); a = ss(1.06, .94, v[:, 1])[:, None]; w /= w.sum(1, keepdims=True); ids = np.c_[ids[:, :3], np.zeros(len(v), int)]; w = np.c_[w[:, :3] * a, 1 - w[:, :3].sum(1) * a[:, 0]]; w /= w.sum(1, keepdims=True)
        if n == 'hand': g2 = ((v - B['handL']) @ D > 0); ids[:] = [ID['foreL'], ID['handL'], 0, 0]; k = ss(-.03, .02, (v - B['handL']) @ D); w = np.c_[1 - k, k, 0 * k, 0 * k]
        PID = dict(head=1, hair=2, crown=3, robe=4, belt=5, skirt=6, sleeve=7, hand=8, leg=9, ribbon=10); gold = ln(col / np.maximum(col.max(1, keepdims=True), 1e-4) - GOLD / GOLD.max()) < .12; mt = np.where(gold, 1., .5 if n == 'hair' else (.25 if n in ('head', 'hand') else 0.))
        for sgn in ((1, -1) if mir else (1,)):
            vv, gg, tt, ii = v, g, t, ids
            if sgn < 0: vv, gg, tt = v * V(-1, 1, 1), g * V(-1, 1, 1), t[:, ::-1]; sw = {ID[b]: ID[b[:-1] + 'R'] for b in bn if b[-1] == 'L'}; ii = np.vectorize(lambda x: sw.get(x, x))(ids)
            P.append(vv); N.append(gg); C.append(np.c_[np.clip(col, 0, 1) ** (1 / 2.2), np.full(len(vv), PID[n] / 255.)]); AO_.append(np.c_[ao(v, g, f, (.012, .03, .06), .8), mt, mt * 0, mt * 0]); J.append(ii); W.append(w); I.append(tt + o); o += len(vv)
    P, N, C, J, W, I = map(np.concatenate, (P, N, C, J, W, I)); q = np.floor(W * 255 + .5).astype(int); q[np.arange(len(q)), q.argmax(1)] += 255 - q.sum(1)
    write(OUT + '/hero.bin', [dict(name='hero', attrs=dict(position=(P, 'f4', False), normal=(i8n(N), 'i1', True), color=(np.round(C * 255), 'u1', True), aux=(np.round(np.concatenate(AO_) * 255), 'u1', True), skinIndex=(J, 'u1', False), skinWeight=(q, 'u1', True), index=(I.ravel(), 'u2', False)))],
          dict(bones=[dict(n=n, p=-1 if p is None else ID[p], t=B[n].round(4).tolist()) for n, p in order]))
    v, g, t = R['wraith']; q = ell(v, V(0, 1.685, .12), V(.13, .175, .215)); inside = ss(.03, -.02, q); A = ao(v, g, f_wraith, (.03, .08, .16), 1.); bone_ = ((v[:, 2] > .33) & (np.abs(v[:, 0]) > .3)) * 1.; fl = ss(1.3, .1, v[:, 1]) * (1 - bone_)
    write(OUT + '/wraith.bin', [dict(name='wraith', attrs=dict(position=(v, 'f4', False), normal=(i8n(g), 'i1', True), aux=(np.c_[fl, A, inside, bone_] * 255, 'u1', True), index=(t.ravel(), 'u2', False)))])
