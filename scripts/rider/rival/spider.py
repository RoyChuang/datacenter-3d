"""The rival, a huntsman spider: fine parts in the rest pose with weights → parts/<name>.npz. spider.py [part ...]"""
import glob, os, sys, json, time
from pathlib import Path
import bpy
sys.path.append(os.path.dirname(glob.glob(os.path.join(sys.prefix, 'lib/python3*/site-packages/bpy/5.1/python/lib/python3*/site-packages/openvdb*.so'))[0]))
sys.dont_write_bytecode = True
ROOT = Path(__file__).resolve().parents[3]
HERE = ROOT / 'node_modules/.cache/rival'
ONLY = sys.argv[1:]
sys.argv = ['model.py', '--', str(HERE)]
sys.path.insert(0, str(ROOT / 'scripts/rider'))
import numpy as np

import model as M
from model import (A1, AT, BONES, D, EYE, FINGERS, H, K, L1, L2, LEG, MIRROR, ROT, SHOULDER, STOUT, V3, along, back, blend, both, box, capsule, chest, creases, dent, depth, ellipsoid, flip, leg_w, limb, linear, loft,
                   noise, other, ring, rod, smax, smin, step, torso, trunk, tube, turned)
(HERE / 'parts').mkdir(exist_ok=True)
T0 = [time.time()]


def save(name, material, v, t, colour, weights, mirror=False, bone=None, scale=1, normals=None):
    if ONLY and name not in ONLY: return
    c = np.tile(linear(colour), (len(v), 1)) if isinstance(colour, str) else np.asarray(colour(v) if callable(colour) else colour, np.float32)
    w = weights(v) if callable(weights) else {weights: np.ones(len(v))}
    p = back(v * scale, bone) if bone else v
    out = []
    for side in (0, 1) if mirror else (0,):
        W = np.zeros((len(v), len(BONES)), np.float32)
        for k, a in w.items(): W[:, BONES.index(other(k) if side else k)] += a
        out.append((p * MIRROR if side else p, t[:, ::-1] if side else t, c, W / np.maximum(W.sum(1, keepdims=True), 1e-6)))
    n = 0; V, T, C, W = [], [], [], []
    for a, b, d, e in out: V.append(a); T.append(b + n); C.append(d); W.append(e); n += len(a)
    np.savez(HERE / 'parts' / f'{name}.npz', v=np.concatenate(V).astype(np.float32), t=np.concatenate(T).astype(np.int32), c=np.concatenate(C).astype(np.float32), w=np.concatenate(W), material=material)
    print(f'{name:10} {n:7} vertices {time.time() - T0[0]:5.1f} s', flush=True); T0[0] = time.time()


def add(name, material, f, lo, hi, h, target, colour, weights, mirror=False, bone=None, scale=1):
    if ONLY and name not in ONLY: return
    v, t = K.solid(f, lo, hi, h, target)[:2]
    save(name, material, v, t, colour, weights, mirror, bone, scale)


# ------------------------------------------------------------------ colours
HIDE = np.stack([linear(c) for c in ('#120e0c', '#3b2e25', '#84705a', '#d2c3a3')])


def hide(p, light, seed=0):
    """0 nearly black … 1 pale: the speckled grey brown of a huntsman."""
    t = np.clip(light + .12 * noise(p, .030, 190 + seed) + .09 * noise(p, .010, 191 + seed) + .05 * noise(p, .0045, 192 + seed), 0, 1) * 3
    i = np.clip(t.astype(int), 0, 2)
    return (HIDE[i] + (HIDE[i + 1] - HIDE[i]) * (t - i)[:, None]).astype(np.float32)


def silk(p, seed=0, dirt=.5):
    d = np.clip(.45 + .5 * noise(p, .05, 300 + seed) + .3 * noise(p, .014, 301 + seed), 0, 1)
    return blend(linear('#bdb39c')[None], linear('#6d614e')[None], np.clip(dirt * 1.3, 0, 1) * d)


def spiral(p, s, a, pitch, seed, lean=.0):
    """Bandage wound round a limb: how far it stands out, 0..1, each turn lying on the one before."""
    k = (s + lean * np.sin(a) * pitch) / pitch + a / (2 * np.pi) + .18 * noise(p, .05, seed)
    f = k - np.floor(k)
    return step(0, .10, f) * (1 - .75 * f) + .10 * np.sin(k * 2 * np.pi * 6) * .3, np.floor(k)


# ------------------------------------------------------------------ trunk
def under(p):
    """A dark skin over everything, ribbed across the belly."""
    x, y, z = p.T
    d = chest(p) - .0035
    k = (y - .535 + .25 * np.abs(x) * (z > 0)) / .0155
    return d - .0022 * np.abs(np.sin(np.pi * k)) ** .6 * step(.50, .525, y) * step(.668, .640, y) - .0008 * creases(p, (0, 1, 0), .02, 11) * step(.64, .67, y)


def plates(p):
    """Breastplate: two halves that meet in a ridge, drawn down to a point, and a collar."""
    x, y, z = p.T; q = flip(p); ax = q[:, 0]
    d = chest(p) - .0125
    d = d - .012 * np.exp(-(ax / .020) ** 2) * step(.60, .67, y) * (z > 0)                                   # keel
    d = d - .010 * np.exp(-((ax - .058) / .034) ** 2 - ((y - .712) / .030) ** 2) * (z > 0)
    low = .628 + .62 * np.maximum(ax - .004, 0) - 1.6 * np.maximum(ax - .060, 0) * (ax > .060) + .35 * np.maximum(ax - .060, 0)
    low = np.where(z > 0, np.minimum(low, .690), .600 + .25 * ax)
    d = smax(d, low - y, .004)
    d = smax(d, y - (.768 - .10 * ax), .004)
    d = smax(d, -capsule(q, SHOULDER + V3(.006, -.006, 0), SHOULDER + V3(.10, -.006, 0), .0520), .005)
    for line, w in (([(0, .762, .12), (.030, .735, .12), (.088, .728, .10)], .0026), ([(0, .700, .13), (.040, .690, .12), (.094, .705, .09)], .0024)):  # where they are joined
        flat = q * V3(1, 1, 0); d = d + (z > 0) * .0045 * np.exp(-(tube(flat, [np.array(a) * V3(1, 1, 0) for a in line], 0) / w) ** 2)
    rim = np.abs(y - low)
    return d - .0022 * step(.007, .003, rim) * (z > 0)


def mark(p):
    """The dark fork on its back and breast, 0..1."""
    q = flip(p); ax, y = q[:, 0], p[:, 1]
    return np.maximum(np.exp(-((ax - .75 * np.maximum(y - .665, 0)) / .0075) ** 2) * step(.63, .66, y), np.exp(-((ax - .050 - .5 * (y - .70)) / .006) ** 2) * step(.68, .70, y) * step(.76, .74, y) * .8)


def plates_colour(p):
    q = flip(p)
    ax, y = q[:, 0], p[:, 1]; low = np.where(p[:, 2] > 0, np.minimum(.628 + .62 * np.maximum(ax - .004, 0) - 1.6 * np.maximum(ax - .060, 0) * (ax > .060) + .35 * np.maximum(ax - .060, 0), .690), .600 + .25 * ax)
    rim = np.maximum(step(.0085, .005, np.abs(y - low)), step(.007, .004, np.abs(y - .768 + .10 * ax)))
    return blend(blend(linear('#1d1613')[None], linear('#3a2a20')[None], np.clip(.35 + .4 * noise(p, .05, 15), 0, 1)), linear('#b9a581')[None], np.clip(rim + .85 * mark(p) * (p[:, 2] > 0), 0, 1))


def belly(p):
    """Four rows of overlapping plates below it."""
    q = flip(p); x, y, z = p.T; d = None
    for i, (cy, half) in enumerate(((.642, .052), (.617, .056), (.592, .056), (.567, .052))):
        k = y - cy + .22 * q[:, 0]
        e = smax(chest(p) - .0095 - .0035 * step(.012, -.012, k), np.maximum(np.abs(k) - .0150, np.maximum(q[:, 0] - half, -z + .02)), .004)
        e = e + .004 * np.exp(-(q[:, 0] / .0022) ** 2)
        d = e if d is None else np.minimum(d, e)
    return d


def cord(p):
    """A rope of silk wound round the waist."""
    d = None
    for i, (y0, tilt, lean) in enumerate(((.552, .06, .02), (.540, -.03, .05), (.528, .10, -.04), (.516, -.02, .00))):
        y = p[:, 1] - y0 - tilt * p[:, 2] - lean * p[:, 0]
        a = np.arctan2(p[:, 0], p[:, 2])
        r = .0070 + .0007 * np.cos(3 * (a * 9 + 0) + y * 300)
        e = np.hypot(chest(p) - .0105, y) - r
        d = e if d is None else np.minimum(d, e)
    return d


def knot(p):
    z = depth(chest, .0, .534) + .013
    c = V3(-.030, .534, z - .002)
    d = smin(ellipsoid(p, c, (.019, .015, .013)), ellipsoid(p, c + V3(.014, .003, -.001), (.012, .010, .010)), .004)
    d = d + .0016 * np.cos((p[:, 0] * .8 + p[:, 1]) * 700)
    for pts in ([(-.030, .530, z), (-.040, .490, z + .010), (-.036, .440, z + .014), (-.044, .395, z + .012)], [(-.026, .530, z), (-.018, .486, z + .012), (-.024, .446, z + .018), (-.016, .412, z + .016)]):
        t = tube(p, pts, (.0062, .0058, .0056, .0060), .01) + .0007 * np.cos(p[:, 1] * 900 + p[:, 0] * 500)
        d = smin(d, t, .003); d = smin(d, ellipsoid(p, pts[-1], (.0080, .0100, .0080)), .002)
    return d


def trousers_colour(p):
    dirt = np.clip(.35 + .45 * noise(p, .09, 51) + .3 * noise(p, .025, 52), 0, 1) * step(.50, .20, p[:, 1])
    return blend(linear('#2b2a2e')[None], linear('#5b5348')[None], .65 * dirt)


def trousers(p):
    q = flip(p)
    d, s = limb(q, LEG, (-.05, .0, .06, .13, .20, L1, L1 + .014, L1 + .032, L1 + .048, L1 + .2), (.058, .064, .0655, .062, .0565, .0530, .0520, .0480, .0405, .028))
    fold = .9 * creases(q, LEG[1] - LEG[0], .034, 141) * step(.06, .18, s) + 1.0 * creases(q, (0, 1, .1), .018, 142) * np.exp(-((s - L1 - .012) / .024) ** 2) + .8 * creases(q, (.7, .7, .2), .030, 143) * step(.09, -.02, s)
    d = d - .0055 * fold * step(L1 + .044, L1 + .024, s) - .0016 * noise(q, .05, 145)
    top = np.maximum(chest(p) - .002 - .002 * creases(p, (.6, .7, 0), .03, 144) * step(.50, .44, p[:, 1]), p[:, 1] - .53)
    return smin(d, top, .022)


def knee(p):
    """Frame of the knee: a plate with a spine, strapped on."""
    d = ellipsoid(p, (0, .004, .010), (.040, .050, .050))
    d = smax(d, -ellipsoid(p, (0, .004, .002), (.040, .056, .048)), .002)
    d = smax(d, .020 - p[:, 2], .004)
    d = smin(d, capsule(p, (0, .018, .054), (0, .046, .086), .013, .0012), .016)
    return d + .0022 * np.exp(-((np.abs(p[:, 0]) - .018 - .2 * p[:, 1]) / .0022) ** 2)


def shin(p):
    """Left leg, world frame: bandages down to a split-toed sock."""
    d, s = limb(p, [LEG[1], LEG[2]], (.02, .05, .09, .14, .19, .225, .26), (.0420, .0440, .0455, .0390, .0315, .0310, .033))
    q = (p - LEG[1]) @ ROT['shinL']; a = np.arctan2(q[:, 0], q[:, 2])
    up, _ = spiral(p, s, a, .0195, 150, .35)
    d = d - .0042 * up * step(.030, .045, s)
    return np.maximum(d, .030 - s)


def foot(p):
    f = (p - LEG[2] * V3(1, 0, 1)) / STOUT; x, y, z = f.T
    d = smin(ellipsoid(f, (0, .034, -.008), (.029, .038, .036)), tube(f, [(0, .050, .004), (.001, .034, .042), (.002, .020, .070)], (.029, .0240, .0195), .01), .016)
    big = smin(ellipsoid(f, (-.014, .017, .082), (.0150, .0165, .030)), ellipsoid(f, (-.011, .020, .055), (.018, .018, .030)), .008)
    rest_ = smin(ellipsoid(f, (.013, .015, .074), (.0185, .0145, .030)), ellipsoid(f, (.008, .018, .052), (.022, .018, .028)), .008)
    d = smin(d, smin(big, rest_, .0012), .012)
    d = smin(d, ellipsoid(f, (0, .016, -.020), (.0255, .03, .028)), .012)
    d = d - .0010 * creases(f, (0, .3, 1), .016, 163) * step(.02, .035, z) * step(.064, .05, z)
    for i, (r, tilt) in enumerate(((.033, .2), (.040, -.25))):                                                 # two bands over the instep
        d = np.minimum(d, smax(d - .0032, np.abs(z - .020 - .020 * i - tilt * x - .35 * (y - .03)) - .0070, .001))
    return smax(d, .004 - y, .003) * STOUT


def claws(p):
    f = (p - LEG[2] * V3(1, 0, 1)) / STOUT
    d = tube(f, [(-.014, .024, .100), (-.015, .026, .118), (-.016, .010, .134)], (.0085, .0062, .0008), .004)
    return np.minimum(d, tube(f, [(.013, .020, .094), (.016, .021, .110), (.018, .007, .124)], (.0080, .0058, .0008), .004)) * STOUT


# ------------------------------------------------------------------ arms
def bands(y, *at):
    """Dark rings across a limb."""
    return np.max([np.exp(-((y - a) / w) ** 2) for a, w in at], 0)


def upper_colour(p):
    deep = M.muscles(p)[1]
    return hide(p, .52 + .10 * M.fibres(p, 30, 121) - .30 * deep - .40 * bands(p[:, 1], (.135, .010), (.060, .007)) * (.6 + .4 * noise(p, .02, 8)), 2)


def forearm_colour(p):
    return hide(p, .50 + .10 * M.fibres(p, 26, 122) - .42 * bands(p[:, 1], (.020, .010)) - .45 * step(-.034, -.046, p[:, 2]), 3)


def bandage(p):
    x, y, z = p.T
    d = M.forearm_shape(p) - .0012; a = np.arctan2(x, z)
    up, _ = spiral(p, y, a, .0150, 201, .5)
    return smax(d - .0040 * up, np.maximum(.052 - y, y - .150), .002)


def wrist(p):
    """Frame of the hand, in palm lengths."""
    x, y, z = p.T
    d = loft(z, x, y, [(-.55, 0, .42, .44, .46, 2.1), (-.30, 0, .385, .405, .43, 2.1), (-.06, 0, .35, .37, .42, 2.2), (.24, 0, .31, .35, .46, 2.4)])
    up, _ = spiral(p * .06, y * .06, np.arctan2(x, z), .0125, 203, .6)
    return d - .065 * up


def claw(q, a, b, c, r):
    return tube(q, [a, b, c], (r, r * .72, .012), .03)


def palm(p):
    d = M.palm(p)
    return d


def nails(p):
    d = None
    for i, (a, r) in enumerate(FINGERS):
        long, lean = (.74, .96, 1.04, .94)[i], a * .62
        k = V3(a * 1.02, (.78, .86, .88, .84)[i], .02)
        at = lambda s, z_: k + V3(np.sin(lean) * s * long, np.cos(lean) * s * long, z_)
        e = claw(p, at(.90, -.02), at(1.18, -.05), at(1.52, -.30), r * .92)
        d = e if d is None else np.minimum(d, e)
    return np.minimum(d, claw(p, (.98, .88, -.14), (1.12, 1.08, -.14), (1.20, 1.34, -.34), .135))


def glove(p):
    worn = np.clip(.40 + .45 * noise(p, .9, 133) + .25 * noise(p, .25, 134), 0, 1)
    return blend(linear('#15110f')[None], linear('#3a2e26')[None], worn)


# ------------------------------------------------------------------ head (in units of half its height)
BALLS = [((.165, .120, .815), .112), ((.460, .165, .640), .200), ((.170, .520, .700), .075), ((.640, .640, .250), .105)]  # eight eyes in two rows, the outer ones in front the largest


def head(p):
    q = flip(p); x, y, z = q.T
    d = smin(ellipsoid(q, (0, .30, -.06), (.80, .56, .82)), ellipsoid(q, (0, .12, .34), (.66, .48, .50)), .18)
    d = smin(d, tube(q, [(0, -.05, .10), (0, -.45, .22)], (.46, .32), .1), .22)                              # jaws and throat
    d = smin(d, ellipsoid(q, (.34, -.22, .30), (.24, .34, .32)), .14)
    d = smax(d, (q - V3(0, .74, 0)) @ K.unit(V3(.10, 1, .18)), .12)                                           # a flat crown
    d = smin(d, tube(q, [(.03, .235, .93), (.24, .315, .93), (.52, .425, .80), (.76, .56, .50), (.86, .74, .16)], (.055, .085, .100, .085, .012), .04), .05)    # the brow, drawn down in the middle
    for c, r in BALLS:
        d = smin(d, np.linalg.norm(q - V3(*c), axis=1) - r * 1.18, .05)
    for c, r in BALLS:
        n = K.unit(V3(*c) * V3(1, .25, 1)); d = smax(d, -(np.linalg.norm(q - V3(*c) - n * r * .25, axis=1) - r * 1.02), .018)
    d = d + .045 * np.exp(-(tube(q, [(0, .9, .30), (0, .9, -.30)], .0) / .30) ** 2) * np.exp(-(x / .035) ** 2)
    for line in ([(0, .80, -.20), (.36, .70, .18), (.66, .52, .44)], [(0, .80, -.20), (.50, .62, -.14), (.80, .36, -.06)], [(0, .80, -.20), (.38, .60, -.56), (.60, .30, -.70)]):  # grooves that run out from the middle
        d = d + dent(q, line, .040, .045)
    return d


def head_colour(p):
    q = flip(p); x, y, z = q.T
    near = np.min([np.linalg.norm(q - V3(*c), axis=1) - r for c, r in BALLS], 0)
    fork = np.min([tube(q, a, 0) for a in ([(0, .80, -.20), (.36, .70, .18), (.66, .52, .44)], [(0, .80, -.20), (.50, .62, -.14), (.80, .36, -.06)], [(0, .80, -.20), (.38, .60, -.56), (.60, .30, -.70)])], 0)
    light = .56 - .46 * step(.16, .02, near) - .34 * np.exp(-(fork / .07) ** 2) - .26 * step(-.15, -.5, y) - .10 * step(0, -.7, z)
    light = light + .34 * step(.10, .02, np.abs(y + .035)) * step(.45, .62, z) * step(.02, .10, near)         # the pale band below its eyes
    return hide(p * .09, light, 5)


def moustache(p):
    """The pale brush that hangs over the jaws."""
    q = flip(p); x, y, z = q.T
    at = [(0, -.035, .875), (.24, -.050, .850), (.48, -.095, .700), (.64, -.17, .48)]
    d = tube(q, at, (.100, .100, .090, .035), .04)
    d = np.minimum(d, smin(d, tube(q, [(a[0], a[1] - .09, a[2] + .045) for a in at], (.055, .055, .048, .012), .03), .06))
    return d - .020 * np.abs(np.sin(x * 46 + 3 * noise(p * .09, .03, 6))) * step(.02, -.14, y + .05) - .006 * np.sin(x * 130)


def strands(name, material, roots, ways, lengths, bend, radius, colour, bone, scale=1, mirror=False, weights=None):
    V, T, C, n = [], [], [], 0
    for r, w, l, c in zip(roots, ways, lengths, colour):
        pts = np.stack([r, r + w * l * .55 + bend * l * .08, r + w * l * .95 + bend * l * .35]); v, t = K.bar(pts, [radius, radius * .8, radius * .12], 4)
        V.append(v); T.append(t + n); C.append(np.tile(c, (len(v), 1))); n += len(v)
    save(name, material, np.concatenate(V).astype(np.float32), np.concatenate(T).astype(np.int32), np.concatenate(C), weights or bone, mirror, bone, scale)


def whiskers():
    """The pale brush below its eyes, that hangs over the jaws."""
    if ONLY and 'whiskers' not in ONLY: return
    rng = np.random.RandomState(3); R, W_, L_, C = [], [], [], []
    for row in range(5):
        for x in np.linspace(-.66, .66, 76):
            a = abs(x) + rng.uniform(-.01, .01); z = .985 - .62 * a ** 1.9 - .035 * row; y = -.040 - .10 * a ** 1.5 - .022 * row
            R.append((x + rng.uniform(-.012, .012), y, z)); W_.append(K.unit(V3(np.sign(x) * (.10 + .75 * a) + rng.uniform(-.16, .16), -1, .42 - .2 * a + rng.uniform(-.1, .1)))); L_.append((.20 + .20 * a) * rng.uniform(.75, 1.15))
            C.append(blend(linear('#e4d6b4')[None], linear('#7f6c50')[None], np.array([rng.uniform(0, .65)]))[0])
    strands('whiskers', 'fur', np.array(R), np.array(W_), L_, np.array([0, -.3, -.3]), .0125, C, 'head', H)


def bristles():
    """Short stiff hair on what is not covered."""
    rng = np.random.RandomState(9)
    for name, bone, scale, many, long, way in (('upper', 'upperL', 1, 520, .013, (0, 1, 0)), ('forearm', 'foreL', 1, 260, .012, (0, 1, 0)), ('head', 'head', H, 620, .17, (0, .35, -1)), ('sac', 'chest', 1, 420, .014, (0, -1, 0))):
        if ONLY and name + 'hair' not in ONLY: continue
        d = np.load(HERE / 'parts' / f'{name}.npz'); v, t = d['v'], d['t']; half = len(v) // 2 if name in ('upper', 'forearm') else len(v); v = v[:half]; t = t[(t < half).all(1)]
        n = K.vertex_normals(v, t); i = rng.choice(half, many, replace=False); q = ((v - AT[bone]) @ ROT[bone]) / scale; n = n @ ROT[bone]; q, n = q[i], n[i]
        keep = np.ones(many, bool)
        if name == 'forearm': keep = q[:, 1] < .05
        if name == 'head': near = np.min([np.linalg.norm(flip(q) - V3(*c), axis=1) - r for c, r in BALLS], 0); keep = (near > .05) & (q[:, 1] > -.3) & ((q[:, 2] < .5) | (q[:, 1] > .2))
        q, n = q[keep], n[keep]; w = np.array([K.unit(a * .75 + np.array(way) * .8) for a in n])
        c = [linear('#120d0b') if rng.uniform() < .7 else linear('#a48f6d') for _ in q]
        strands(name + 'hair', 'fur', q, w, long * rng.uniform(.6, 1.25, len(q)), np.array(way) * .5, long * .055, c, bone, scale, name in ('upper', 'forearm'))


def fang_base(p):
    """One of the two thick jaws."""
    d = tube(p, [(.19, -.12, .72), (.215, -.42, .86), (.20, -.80, .84)], (.180, .205, .165), .1)
    d = smax(d, .012 - p[:, 0], .03)
    return d - .012 * np.abs(np.sin(p[:, 0] * 22 + 2 * noise(p * .09, .03, 7))) * step(.0, -.2, p[:, 1])


def fang(p):
    return tube(p, [(.26, -.86, .88), (.25, -1.06, .96), (.13, -1.24, .94), (.035, -1.30, .84)], (.105, .085, .055, .008), .05)


def palp(p):
    pts = [(.50, -.40, .36), (.76, -.50, .66), (.84, -.80, .92), (.70, -1.06, 1.08)]
    d = tube(p, pts, (.085, .078, .060, .050), .03)
    d = smin(d, ellipsoid(p, pts[3], (.078, .115, .095)), .05)
    for c in pts[1:3]: d = d + .016 * np.exp(-((np.linalg.norm(p - V3(*c), axis=1) - .09) / .02) ** 2)
    return d


def heads():
    def part(name, material, f, lo, hi, h, target, colour, mirror=False, bone='head'):
        add(name, material, f, lo, hi, h, target, colour, bone, mirror, 'head', H)
    part('head', 'hide', head, (-1.05, -1, -1.05), (1.05, 1.1, 1.15), .020, 60000, head_colour)
    whiskers()
    part('jaws', 'hide', fang_base, (-.05, -1.1, .4), (.5, .2, 1.15), .016, 16000, lambda p: blend(hide(p * .09, .30 - .25 * step(-.3, -.8, p[:, 1]), 6), linear('#4a1713')[None], .55 * step(-.15, -.6, p[:, 1])), True, 'head')
    part('fang', 'chitin', fang, (-.05, -1.45, .6), (.45, -.7, 1.15), .012, 6000, lambda p: blend(linear('#2a0c0a')[None], linear('#0b0707')[None], step(-.9, -1.15, p[:, 1])), True, 'head')
    part('palp', 'hide', palp, (.3, -1.35, .1), (1, -.2, 1.25), .016, 9000, lambda p: hide(p * .09, .55 - .40 * np.exp(-((p[:, 1] + .62) / .07) ** 2) - .35 * step(-.96, -1.06, p[:, 1]), 7), True, 'jawL')
    u, w = np.meshgrid(np.linspace(0, 2 * np.pi, 49), np.linspace(0, np.pi, 25)); ball = np.stack([np.sin(w) * np.cos(u), np.cos(w), np.sin(w) * np.sin(u)], -1).reshape(-1, 3)
    i, j = (a.ravel() for a in np.meshgrid(np.arange(24), np.arange(48), indexing='ij')); a = i * 49 + j; t = np.concatenate([np.stack([a, a + 50, a + 49], 1), np.stack([a, a + 1, a + 50], 1)])
    V, T, C = [], [], []
    for n, (c, r) in enumerate(BALLS):
        V.append(ball * r + V3(*c)); T.append(t + n * len(ball)); ahead = K.unit(V3(*c) * V3(1, .15, 1) + V3(0, 0, .5)); C.append(np.repeat(np.clip(ball @ ahead, 0, 1)[:, None], 3, 1))
    save('eyes', 'eye', np.concatenate(V).astype(np.float32), np.concatenate(T).astype(np.int32), np.concatenate(C), 'head', True, 'head', H)


# ------------------------------------------------------------------ what it wears
def pauldron(p):
    """The wing case of a roach over the left shoulder, frame of the upper arm."""
    q = p - V3(-.012, .012, 0)
    d = np.abs(ellipsoid(q, (-.004, .012, 0), (.072, .112, .080))) - .0022
    d = smax(d, q[:, 0] - .004, .003)
    a = np.arctan2(q[:, 2], -q[:, 0])
    d = smax(d, q[:, 1] - (.070 - .030 * np.abs(a) ** 1.5), .003)
    return d - .0016 * np.cos(a * 22 + q[:, 1] * 8) * step(.075, .03, q[:, 1]) - .0016 * step(.008, .002, (.070 - .030 * np.abs(a) ** 1.5) - q[:, 1])


def pauldron_colour(p):
    q = p - V3(-.012, .012, 0); a = np.arctan2(q[:, 2], -q[:, 0]); edge = (.070 - .030 * np.abs(a) ** 1.5) - q[:, 1]
    return M.chitin(p, .46 + .08 * np.cos(a * 22 + q[:, 1] * 8) + .22 * step(.016, .002, edge) - .10 * step(-.03, -.09, q[:, 1]), 8)


def straps(p):
    """Two cords across the breast that hold it."""
    d = None
    n_ = K.unit(V3(-.62, .78, 0)); t = (p - V3(-.03, .690, 0)) @ n_
    return smax(np.abs(chest(p) - .0185 - .006 * np.exp(-(p[:, 0] / .03) ** 2) * (p[:, 2] > 0)) - .0030, np.abs(t) - .0095, .0015) + .0007 * np.exp(-((np.abs(t) - .0070) / .0007) ** 2)


def scarf(p):
    """Silk round its neck, in three loose turns."""
    a = np.linspace(-np.pi, np.pi, 41)[:-1]; d = None
    for i, (yf, yb, xw, zf, zb, r) in enumerate(((.738, .808, .100, .094, .098, .0165), (.752, .826, .086, .082, .088, .0155), (.770, .842, .072, .066, .078, .0135))):
        y = (yf + yb) / 2 - (yb - yf) / 2 * np.cos(a) + .006 * np.sin(2 * a + 2 * i)
        c = np.stack([xw * np.sin(a), y, np.where(np.cos(a) > 0, zf, zb) * np.cos(a) - .004], 1).astype(np.float32)
        e = tube(p, list(c) + [c[0]], r, .003); d = e if d is None else smin(d, e, .0025)
    return d - .0034 * creases(p, (.15, 1, .1), .016, 311) - .0010 * creases(p, (.15, 1, .1), .007, 312)


def sac(p):
    """On its back between the legs: the abdomen, with a dark mark down the middle and spinnerets below. Frame of the chest"""
    x, y, z = p.T; q = flip(p)
    d = ellipsoid(q, (0, -.040, -.128), (.072, .120, .062)); d = smin(d, ellipsoid(q, (0, .035, -.118), (.060, .060, .050)), .03)
    for s, l in ((.010, .030), (.020, .022)): d = smin(d, capsule(q, (s, -.150, -.128), (s * 1.6, -.150 - l, -.134), .0080, .0040), .006)
    for i in range(5): d = d + .0022 * np.exp(-((y - .03 + i * .034 + 2.2 * q[:, 0] ** 2 * 6) / .0030) ** 2) * (z < -.11)
    return d


def sac_colour(p):
    q = flip(p); ax, y = q[:, 0], p[:, 1]
    heart = step(.006, .0, ax - .016 - .010 * np.cos((y + .02) * 95) * step(-.15, -.02, y) + .05 * np.maximum(-y - .06, 0)) * (p[:, 2] < -.12)
    return hide(p, .52 - .40 * heart + .20 * np.exp(-((ax - .032) / .007) ** 2) * (1 - heart) - .25 * step(-.14, -.17, y), 9)


def make():
    add('under', 'suit', under, (-.20, .44, -.11), (.20, .84, .12), .0026, 60000, lambda p: blend(linear('#17151a')[None], linear('#2c282b')[None], np.clip(.4 + .5 * noise(p, .04, 12), 0, 1)), trunk)
    add('plates', 'shell', plates, (-.17, .58, -.12), (.17, .80, .135), .0018, 60000, plates_colour, trunk)
    add('belly', 'shell', belly, (-.08, .53, .0), (.08, .67, .12), .0016, 30000, lambda p: blend(linear('#8d7757')[None], linear('#4d3b2c')[None], np.clip(.35 + .25 * noise(p, .03, 16) + .5 * np.exp(-(np.abs(p[:, 0]) / .008) ** 2) + .4 * step(.030, .055, np.abs(p[:, 0])), 0, 1)), trunk)
    add('trousers', 'canvas', trousers, (-.23, .18, -.11), (.23, .55, .15), .0028, 50000, trousers_colour, lambda p: both(p, leg_w))
    add('cord', 'silk', cord, (-.14, .49, -.12), (.14, .58, .12), .0014, 50000, lambda p: silk(p, 1), trunk)
    add('knot', 'silk', knot, (-.08, .37, .04), (.02, .57, .14), .0014, 16000, lambda p: silk(p, 2), 'hip')
    add('knee', 'shell', knee, (-.05, -.06, .0), (.05, .07, .10), .0015, 14000, lambda p: hide(p, .46 - .35 * step(.06, .08, p[:, 2]) + .12 * step(-.02, -.045, p[:, 1]), 10), 'kneeL', True, 'kneeL')
    add('shin', 'silk', shin, (.04, .02, -.08), (.21, .27, .09), .0017, 50000, lambda p: silk(p, 3, .75), lambda p: along(p, LEG, ['thighL', 'kneeL', 'shinL', 'footL'], (-.02, .0)), True)
    add('foot', 'canvas', foot, (.05, -.004, -.08), (.21, .12, .17), .0017, 30000, lambda p: blend(linear('#1b191c')[None], linear('#4b443b')[None], np.clip(.3 + .6 * noise(p, .04, 13), 0, 1) * step(.08, .0, p[:, 1])), 'footL', True)
    add('claws', 'chitin', claws, (.05, -.004, .08), (.21, .06, .20), .0011, 5000, '#0d0908', 'footL', True)
    add('upper', 'hide', M.upper, (-.085, -.075, -.085), (.07, A1 + .03, .085), .0018, 40000, upper_colour, 'upperL', True, 'upperL')
    add('forearm', 'hide', M.forearm, (-.055, -.04, -.075), (.055, .165, .055), .0016, 30000, forearm_colour, 'foreL', True, 'foreL')
    add('bandage', 'silk', bandage, (-.055, .045, -.055), (.055, .155, .06), .0013, 30000, lambda p: silk(p, 4, .7), 'foreL', True, 'foreL')
    G = D['hand']
    add('wrist', 'silk', wrist, (-.7, -.6, -.7), (.7, .30, .7), .022, 16000, lambda p: silk(p * G, 5, .7), 'handL', True, 'handL', G)
    add('fist', 'leather', M.fist, (-.75, -.2, -1.1), (.95, 1.3, .5), .024, 24000, glove, 'fistL', True, 'fistL', G)
    add('palm', 'leather', palm, (-1.0, -.2, -.5), (1.4, 2.2, .45), .026, 24000, glove, 'palmL', True, 'palmL', G)
    add('nails', 'chitin', nails, (-1.2, 1.2, -.6), (1.5, 2.7, .3), .018, 8000, '#0d0908', 'palmL', True, 'palmL', G)
    heads()
    add('pauldron', 'chitin', pauldron, (-.10, -.12, -.10), (.02, .13, .10), .0014, 40000, pauldron_colour, 'upperL', False, 'upperL')
    add('straps', 'leather', straps, (-.16, .58, -.13), (.17, .84, .15), .0013, 30000, '#35190f', trunk)
    add('scarf', 'wool', scarf, (-.14, .70, -.13), (.14, .88, .14), .0019, 50000, lambda p: blend(linear('#1e1a30')[None], linear('#40385a')[None], np.clip(.4 + .5 * noise(p, .05, 17) + .2 * noise(p, .015, 18), 0, 1)), lambda p: {'chest': 1 - .5 * step(.77, .83, p[:, 1]), 'neck': .5 * step(.77, .83, p[:, 1])})
    add('sac', 'hide', sac, (-.10, -.21, -.21), (.10, .12, -.04), .0020, 40000, sac_colour, 'chest', False, 'chest')

    bristles()


make()
