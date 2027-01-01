"""The rider, a cockroach in a torn cloak, modelled in its rest pose. Run by build.mjs:

blender -b --factory-startup --python-exit-code 1 -P scripts/rider/model.py -- <folder with skeleton.json> → model.npz

Every part is a distance field (see ../chase/people.py) that is meshed twice: finely, with the colours and materials that
bake.py turns into textures, and thinly, with weights, for the game. Parts of a pair are baked once and mirrored.
Axes as in the game: +x its left, +y up, +z front. One unit is about its height."""
import json
import re
import sys
import time
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'chase'))
import numpy as np
import people as K
from people import V3, capsule, creases, dent, ellipsoid, limb, linear, loft, noise, smax, smin, step, tube

HERE = Path(sys.argv[sys.argv.index('--') + 1])
DATA = json.loads((HERE / 'skeleton.json').read_text())
D, REST = DATA['D'], DATA['rest']
BONES = list(REST)
AT = {k: np.array(v[0], np.float32) for k, v in REST.items()}
ROT = {}
for k, v in REST.items():
    x, y, z, w = v[1]
    ROT[k] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                       [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]], np.float32)
back = lambda q, bone: q @ ROT[bone].T + AT[bone]
HIGH, LOW, CLOCK = [], [], [time.time()]
MIRROR = np.array([-1, 1, 1], np.float32)
other = lambda name: re.sub(r'L(\d*)$', r'R\1', name)
# Triangles in the game
BUDGET = dict(shirt=2300, vest=3000, trousers=3200, boot=1400, sole=260, belt=800, sash=700, forearm=900, bracer=560, hand=1100, head=3600, labrum=240, jaw=420, palp=260,
              flange=1000, wire=260, house=760, bolt=120, bottle=320, strap=220, buttons=480, buckle=520, pouch=340, cowl=1700, brooch=340)


def turned(p, c, r, yaw=0, pitch=0, roll=0):
    cy, sy, cp, sp, cr, sr = np.cos(yaw), np.sin(yaw), np.cos(pitch), np.sin(pitch), np.cos(roll), np.sin(roll)
    m = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]]) @ np.array([[1, 0, 0], [0, cp, -sp], [0, sp, cp]]) @ np.array([[cr, -sr, 0], [sr, cr, 0], [0, 0, 1]])
    return ellipsoid((p - np.asarray(c, np.float32)) @ m.astype(np.float32), (0, 0, 0), r), m.astype(np.float32)


def box(p, c, half, r):
    q = np.abs(p - np.asarray(c, np.float32)) - np.asarray(half, np.float32) + r
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(0, q.max(1)) - r


def rod(p, a, b, r, round_=0.001):
    """Cylinder with flat ends."""
    a, b = np.asarray(a, np.float32), np.asarray(b, np.float32)
    n = (b - a) / np.linalg.norm(b - a)
    t = (p - a) @ n
    q = np.stack([np.linalg.norm(p - a - t[:, None] * n, axis=1) - r + round_, np.abs(t - np.linalg.norm(b - a) / 2) - np.linalg.norm(b - a) / 2 + round_], 1)
    return np.linalg.norm(np.maximum(q, 0), axis=1) + np.minimum(0, q.max(1)) - round_


def ring(p, c, axis, R, r):
    axis = np.asarray(axis, np.float32)
    q = p - np.asarray(c, np.float32)
    t = q @ axis
    return np.hypot(np.linalg.norm(q - t[:, None] * axis, axis=1) - R, t) - r


flip = lambda p: np.abs(p) * V3(1, 0, 0) + p * V3(0, 1, 1)
tone = lambda *c: np.stack([linear(x) if isinstance(x, str) else x for x in c]).astype(np.float32)


def blend(a, b, t):
    return a + (b - a) * np.asarray(t, np.float32)[:, None]


def add(name, material, f, lo, hi, h, target, colour, weights, mirror=False, bone=None, scale=1):
    """A field (in the frame of `bone` and measured in `scale`, else of the world) → a part. colour(p) and weights(p) take
    points in that same frame."""
    fine, thin = K.solid(f, lo, hi, h, target), K.solid(f, lo, hi, h, BUDGET[name])
    put(name, material, fine, colour(fine[0]) if callable(colour) else colour, thin, weights, mirror, bone, scale)


def put(name, material, fine, colour, thin, weights, mirror=False, bone=None, scale=1, uv=None):
    """fine: (vertices, triangles) to bake from, or None; thin: (vertices, triangles, normals) for the game; uv: its own
    place on a picture, for what is not baked."""
    place = (lambda v: back(v * scale, bone)) if bone else (lambda v: v)
    if fine:
        v, t = fine[:2]
        HIGH.append(dict(name=name, material=material, v=place(v).astype(np.float32), t=t, c=np.tile(linear(colour), (len(v), 1)) if isinstance(colour, str) else np.asarray(colour, np.float32)))
    v, t, n = thin
    w = weights(v) if callable(weights) else {weights: np.ones(len(v))}
    v, n = place(v), n @ ROT[bone].T if bone else n
    for side in (0, 1) if mirror else (0,):
        W = np.zeros((len(v), len(BONES)), np.float32)
        for k, a in w.items():
            W[:, BONES.index(other(k) if side else k)] += a
        LOW.append(dict(name=name, material=material, side=side, uv=uv, v=(v * MIRROR if side else v).astype(np.float32), n=(n * MIRROR if side else n).astype(np.float32), t=t[:, ::-1] if side else t, w=W / np.maximum(W.sum(1, keepdims=True), 1e-6)))
    print(f'{name:10} {len(fine[1]) if fine else 0:6} → {len(t):5} triangles{" x 2" if mirror else "":4} {time.time() - CLOCK[0]:5.1f} s', flush=True)
    CLOCK[0] = time.time()


def outward(v, t, *more):
    """Closed shapes that are not fields: their triangles turned so that they face outwards."""
    inside_out = np.einsum('ij,ij->i', v[t[:, 0]], np.cross(v[t[:, 1]], v[t[:, 2]])).sum() < 0
    return (v, t[:, ::-1] if inside_out else t, *more)


def shell(v, t):
    """A mesh that is its own thin version."""
    v, t = outward(v, t)
    return v, t, K.vertex_normals(v, t)


# ------------------------------------------------------------------ weights

LINE = [('hip', .505), ('spine', .605), ('chest', .69), ('neck', .788), ('head', .845)]


def trunk(p):
    y, out, free = p[:, 1], {}, np.ones(len(p), np.float32)
    for (a, ya), (b, yb) in zip(LINE[:-1], LINE[1:]):
        t = step(ya, yb, y)
        out[a], free = free * (1 - t), free * t
    out['head'] = free
    return out


def along(p, points, bones, blend_, core=None, mask=None):
    """Weights of a limb: root → joint → end, growing out of the trunk over the first bit."""
    a, k, b = points
    l1, l2 = np.linalg.norm(k - a), np.linalg.norm(b - k)
    _, s = limb(p, [a, k, b], (0, 1), (0, 0))
    own = step(blend_[0], blend_[1], s)
    if mask is not None:
        own = own * mask(p)
    t = s - l1
    lo, hi = 1 - step(-.045, .002, t), step(-.002, .045, t)
    out = {bones[0]: own * lo, bones[1]: own * (1 - lo - hi), bones[2]: own * hi}
    if len(bones) > 3:
        e = step(l1 + l2 - .03, l1 + l2 + .004, s)
        out[bones[2]] = out[bones[2]] * (1 - e)
        out[bones[3]] = own * e
        if bones[3].startswith('foot'):
            e = np.maximum(e, step(.062, .038, p[:, 1]))
            out = {k: a * (1 - e) for k, a in out.items()}
            out[bones[3]] += e
    for key, v in trunk(p).items():
        out[key] = out.get(key, 0) + v * (1 - own)
    return out


ARM = [AT['upperL'], AT['foreL'], AT['handL']]
LEG = [AT['thighL'], AT['shinL'], AT['footL']]
A1, A2, L1, L2 = D['arm'][0], D['arm'][1], D['leg'][0], D['leg'][1]
sleeve_w = lambda p: along(p, ARM, ['upperL', 'elbowL', 'foreL', 'handL'], (-.035, .045), mask=lambda p: step(.100, .126, p[:, 0] + .25 * np.maximum(0, p[:, 1] - .74)))
leg_w = lambda p: along(p, LEG, ['thighL', 'kneeL', 'shinL'], (-.02, .085), mask=lambda p: step(-.004, .02, p[:, 0]))

# ------------------------------------------------------------------ trunk and clothes

#        y     centre front  back   half   roundness
TORSO = [(.400, .000, .050, .056, .080, 2.3), (.470, .000, .064, .068, .095, 2.3), (.505, .000, .064, .066, .091, 2.3), (.545, .001, .060, .058, .079, 2.3), (.585, .003, .060, .055, .076, 2.3),
         (.630, .005, .068, .060, .088, 2.4), (.680, .006, .078, .070, .105, 2.5), (.715, .004, .075, .073, .112, 2.5), (.745, .000, .061, .067, .106, 2.4), (.768, -.003, .047, .052, .078, 2.2),
         (.785, -.004, .037, .040, .047, 2.0), (.805, -.002, .030, .032, .034, 2.0), (.850, .004, .029, .030, .032, 2.0)]


def torso(p):
    return loft(p[:, 2], p[:, 0], p[:, 1], TORSO)


def shirt(p):
    q = flip(p)
    d, s = limb(q, [ARM[0], ARM[1], ARM[2]], (-.02, .03, .08, .115, .135, .30), (.040, .0395, .037, .0365, .0355, .030))
    d = smin(d, ellipsoid(q, ARM[0] + V3(-.006, -.006, 0), (.046, .043, .043)), .02)
    d = np.maximum(d, s - .124)
    fold = creases(q, ARM[1] - ARM[0], .021, 3) * step(.0, .05, s) + .7 * creases(q, (.6, .2, .7), .03, 9) * step(.10, .0, s)
    d = d - .0032 * fold
    roll = smin(np.abs(s - .117) - .004, np.abs(s - .117) - .004, .001)
    a = ARM[0] + (ARM[1] - ARM[0]) / A1 * .116
    n = (ARM[1] - ARM[0]) / A1
    for off, R in ((-.006, .0365), (.004, .0385), (.013, .0365)):                                                              # rolled up
        d = smin(d, ring(q, a + n * off, n, R - .002, .0062 + .0012 * noise(q, .03, 5)), .003)
    return smin(torso(p) - .001, d, .022)


VEST = linear('#4a2b1a')


def vest(p):
    x, y, z = p.T
    ax = np.abs(x)
    d = torso(p) - .0085
    flare = step(.525, .46, y)
    d = d - .006 * flare
    d = d - .0022 * creases(p, (0, 1, .15), .026, 21) * np.exp(-((y - .575) / .035) ** 2) - .0015 * creases(p, (.5, .8, 0), .034, 22) * step(.62, .70, y)
    d = smax(d, -capsule(flip(p), (.124, .748, 0), (.24, .748, 0), .046), .004)
    d = smax(d, np.minimum((y - .712) * .62 - ax, z), .003)
    hem = .438 + .030 * step(.034, .0, ax) * (z > 0) + .018 * step(.02, .075, ax) - .016 * (z < 0) * step(.06, .02, ax)
    d = np.maximum(d, hem - y)
    d = np.maximum(d, np.where((z < 0) & (y < .50), step(.50, .44, y) * .006 - ax, -1))
    edge = (x - .011) * (z > 0) + (z <= 0)
    d = d + .0032 * step(.0, .0012, edge) * (z > 0)                                                                             # one side laps over the other
    d = d + .0009 * np.exp(-((x - .0065) / .0009) ** 2) * (z > 0)                                                          # seam along the edge
    seam = np.exp(-((ax - .058 - .10 * (y - .60)) / .0012) ** 2) * (z > 0) + np.exp(-((ax - .050 - .08 * (y - .60)) / .0012) ** 2) * (z <= 0)
    return d + .0011 * seam


def vest_colour(p):
    x, y, z = p.T
    worn = np.clip(.5 + .5 * noise(p, .07, 31) + .25 * noise(p, .02, 32), 0, 1)
    c = blend(linear('#3a2013')[None], linear('#6b4226')[None], worn)
    return c * (1 - .35 * step(.50, .44, y))[:, None]


def trousers(p):
    q = flip(p)
    x, y, z = q.T
    d, s = limb(q, LEG, (-.05, .0, .06, .13, .20, L1, L1 + .014, L1 + .032, L1 + .048, L1 + .2), (.050, .053, .0535, .048, .0430, .0415, .0420, .0385, .0335, .027))
    fold = .9 * creases(q, LEG[1] - LEG[0], .030, 41) * step(.10, .20, s) + 1.0 * creases(q, (0, 1, .1), .016, 42) * np.exp(-((s - L1 - .006) / .018) ** 2) + .8 * creases(q, (.7, .7, .2), .030, 43) * step(.09, -.02, s)
    d = d - .0052 * fold * step(L1 + .036, L1 + .020, s) - .0016 * noise(q, .05, 45)
    d = d - .0030 * np.exp(-((s - L1 - .012) / .011) ** 2)
    top = np.maximum(torso(p) - .002 - .002 * creases(p, (.6, .7, 0), .03, 44) * step(.50, .44, y), y - .53)
    d = smin(d, top, .030)
    knee = (q - LEG[1]) @ ROT['kneeL']
    patch = np.maximum(np.maximum(np.abs(knee[:, 0]) - .024, np.abs(knee[:, 1] - .012) - .034), -knee[:, 2])                    # a patch on each knee
    d = d - .0016 * step(.0015, -.0005, patch)
    side = np.exp(-((z + .004) / .0011) ** 2) * (x > LEG[0][0]) * (s < L1)
    return d + .001 * side


def trousers_colour(p):
    q = flip(p)
    knee = (q - LEG[1]) @ ROT['kneeL']
    patch = np.maximum(np.maximum(np.abs(knee[:, 0]) - .024, np.abs(knee[:, 1] - .012) - .034), -knee[:, 2])
    dirt = np.clip(.35 + .45 * noise(p, .09, 51) + .3 * noise(p, .025, 52), 0, 1) * step(.50, .22, p[:, 1])
    c = blend(linear('#a39c8b')[None], linear('#5f5646')[None], .8 * dirt)
    return blend(c, linear('#6e6250')[None], .8 * step(.001, -.001, patch))


def boot(p):
    """Left leg, world frame."""
    d, s = limb(p, [LEG[1], LEG[2]], (.02, .05, .09, .14, .19, .225, .26), (.0425, .0400, .0395, .0350, .0290, .0285, .030))
    axis = (LEG[2] - LEG[1]) / L2
    d = d - .0022 * creases(p, axis, .019, 61) * step(.13, .20, s) - .0012 * creases(p, axis, .03, 62) * step(.06, .12, s) * step(.17, .12, s)
    d = np.maximum(d, .036 - s)
    cuff = np.maximum(limb(p, [LEG[1], LEG[2]], (.02, .07, .09), (.0468, .0440, .0425))[0], np.maximum(.030 - s, s - (.064 + .010 * np.abs(p[:, 0] - LEG[1][0]) / .04)))
    f = p - LEG[2] * V3(1, 0, 1)
    x, y, z = f.T
    foot = smin(ellipsoid(f, (0, .034, -.008), (.029, .036, .036)), tube(f, [(0, .048, .004), (.001, .034, .042), (.002, .022, .072)], (.029, .0255, .022), .01), .016)
    foot = smin(foot, ellipsoid(f, (.003, .020, .076), (.0305, .0205, .036)), .014)
    foot = smin(foot, ellipsoid(f, (0, .016, -.020), (.0255, .03, .028)), .012)
    foot = foot + .0011 * np.exp(-((z - .062 - .15 * np.abs(x)) / .0013) ** 2) * step(.012, .02, y)                            # toe cap
    foot = foot - .0016 * creases(f, (0, .3, 1), .016, 63) * step(.02, .035, z) * step(.064, .05, z) * step(.02, .03, y)
    foot = smax(foot, .007 - y, .003)
    d = smin(d, foot, .018)
    return smin(d, cuff, .0015)


def sole(p):
    x, y, z = (p - LEG[2] * V3(1, 0, 1)).T
    half = K.spline((-.048, -.036, -.01, .03, .075, .1, .114), (.012, .0250, .0265, .0265, .0335, .027, .012), z)
    out = np.hypot(np.maximum(np.abs(x - .0015) - half, 0), np.maximum(np.maximum(-.046 - z, z - .1125), 0)) + np.minimum(np.abs(x - .0015) - half, 0)
    d = np.maximum(out, np.maximum(-y, y - .0095 - .005 * step(.085, .11, z)))
    d = np.maximum(d, np.where((z > -.012) & (z < .03), .0045 - y, -1))
    return d + .0008 * (np.sin(z * 900) > .6) * (y < .006)


def boot_colour(p):
    _, s = limb(p, [LEG[1], LEG[2]], (0, 1), (0, 0))
    worn = np.clip(.45 + .5 * noise(p, .05, 71) + .3 * noise(p, .016, 72), 0, 1)
    c = blend(linear('#351a10')[None], linear('#6a3a20')[None], worn)
    return blend(c, linear('#82705a')[None], .5 * step(.045, .0, p[:, 1]) * np.clip(.5 + .6 * noise(p, .03, 73), 0, 1))


def belt(p):
    y = p[:, 1] - .541 - .07 * p[:, 2] - .03 * p[:, 0]
    return smax(np.abs(torso(p) - .0135) - .0032, np.abs(y) - .0115, .0015) + .0007 * np.exp(-((np.abs(y) - .0085) / .0008) ** 2)


def sash(p):
    """A strap from the right shoulder to the left hip."""
    n = np.array([.74, .67, 0], np.float32) / np.hypot(.74, .67)
    t = (p - V3(-.012, .668, 0)) @ n
    return smax(np.abs(torso(p) - .0125) - .0026, np.maximum(np.abs(t) - .0095, .530 - p[:, 1]), .0015) + .0006 * np.exp(-((np.abs(t) - .0070) / .0007) ** 2)


def trunk_parts():
    add('shirt', 'linen', shirt, (-.24, .60, -.1), (.24, .80, .1), .0032, 9000, lambda p: blend(linear('#a8987a')[None], linear('#6f6049')[None], np.clip(.35 + .5 * noise(p, .05, 81), 0, 1)),
        lambda p: both(p, sleeve_w))
    add('vest', 'leather', vest, (-.13, .42, -.1), (.13, .80, .1), .0027, 13000, vest_colour, trunk)
    add('trousers', 'canvas', trousers, (-.20, .19, -.1), (.20, .55, .15), .0032, 14000, trousers_colour, lambda p: both(p, leg_w))
    add('boot', 'leather', boot, (.05, .005, -.07), (.18, .26, .15), .0026, 7500, boot_colour, lambda p: along(p, LEG, ['thighL', 'kneeL', 'shinL', 'footL'], (-.02, .0)), mirror=True)
    add('sole', 'rubber', sole, (.06, -.004, -.06), (.18, .022, .13), .0018, 1600, '#1a1310', 'footL', mirror=True)
    add('belt', 'leather', belt, (-.12, .51, -.1), (.12, .57, .1), .0016, 4500, '#2a170e', trunk)
    add('sash', 'leather', sash, (-.14, .52, -.1), (.14, .80, .1), .0016, 4500, '#3b2214', trunk)


def both(p, weights):
    """weights() knows the left side only."""
    left, right = weights(p), weights(p * MIRROR)
    out, l = {}, step(-.004, .004, p[:, 0])
    for side, w in ((l, left), (1 - l, right)):
        for k, a in w.items():
            k = other(k) if side is not l else k
            out[k] = out.get(k, 0) + a * side
    return out


# ------------------------------------------------------------------ arms: bare shell below the rolled sleeves

def forearm(p):
    """Frame of the forearm: y from the elbow to the wrist, -z the outer edge."""
    x, y, z = p.T
    d = loft(z, x, y, [(-.030, 0, .020, .020, .020, 2), (-.01, 0, .026, .026, .025, 2), (.02, -.001, .027, .029, .027, 2.1), (.05, -.001, .026, .029, .027, 2.1), (.09, 0, .021, .023, .022, 2.1), (.125, 0, .0165, .017, .0185, 2.1), (.150, 0, .015, .015, .018, 2)])
    for at, depth in ((.006, .0035), (.128, .002)):
        d = d + depth * np.exp(-((y - at - .12 * np.abs(z)) / .0022) ** 2)
    d = d + .0016 * np.exp(-((np.abs(x) - .011) / .0016) ** 2) * (z < 0) * step(.012, .03, y)
    for i, at in enumerate((.022, .042, .062, .082)):                                                                          # the spines on a roach's shin
        for s in (-1, 1):
            a = V3(s * .009, at, -.021)
            d = smin(d, capsule(p, a, a + V3(s * .010, .017, -.021 + .002 * i), .0046, .0006), .004)
    return d


CHITIN = [linear(c) for c in ('#2e0d08', '#6e2312', '#a8481f', '#d08a45')]


def chitin(p, lightness, seed=0):
    """0 nearly black … 1 amber; speckled as a roach's shell is."""
    t = np.clip(lightness + .10 * noise(p, .035, 90 + seed) + .06 * noise(p, .011, 91 + seed), 0, 1) * 3
    i = np.clip(t.astype(int), 0, 2)
    c = np.stack(CHITIN)
    return (c[i] + (c[i + 1] - c[i]) * (t - i)[:, None]).astype(np.float32)


def bracer(p):
    x, y, z = p.T
    core = loft(z, x, y, [(.04, -.001, .026, .029, .027, 2.1), (.06, -.001, .026, .028, .027, 2.1), (.09, 0, .021, .023, .022, 2.1), (.125, 0, .0165, .017, .0185, 2.1), (.140, 0, .0155, .016, .018, 2)])
    d = smax(core - .0042 - .001 * creases(p, (0, 1, 0), .02, 101), np.maximum(.058 - y, y - .134), .002)
    for at in (.068, .096, .123):
        d = smin(d, smax(core - .0066, np.abs(y - at) - .0042, .001), .0006)
    return d


def hand(p):
    """Frame of the hand in palm lengths: fingers towards +y, palm towards -z; the fingers fold at two joints."""
    d = smin(ellipsoid(p, (0, .42, 0), (.56, .58, .30)), ellipsoid(p, (0, .08, 0), (.44, .30, .34)), .2)
    for i, (x, length, r) in enumerate(((-.43, 1.52, .135), (-.145, 1.72, .15), (.145, 1.76, .15), (.42, 1.62, .145))):
        a, b, c, e = V3(x, .78, .02), V3(x * 1.06, 1.08, .02), V3(x * 1.1, 1.36, -.01), V3(x * 1.12, length, -.06)
        finger = tube(p, [a, b, c, e], (r * 1.02, r * .98, r * .9, r * .62), .05)
        for k in (b, c):
            finger = finger + .028 * np.exp(-((p[:, 1] - k[1]) / .035) ** 2)
        d = smin(d, finger, .07)
        d = smin(d, ellipsoid(p, (x, .84, .11), (.14, .15, .12)), .06)                                                         # knuckles
    thumb = tube(p, [(.36, .22, -.10), (.72, .52, -.20), (.90, .86, -.24)], (.20, .175, .10), .06)
    d = smin(d, thumb, .10)
    return d + .03 * np.exp(-((p[:, 1] - .62 + .1 * p[:, 0] ** 2) / .04) ** 2) * (p[:, 2] > .1)


def hand_w(p):
    x, y, z = p.T
    thumb = step(.30, .58, x - .45 * y) * step(.15, .4, y) * (1 - step(1.0, 1.1, y))
    f, t = step(.9 - .14, .9 + .14, y), step(1.34 - .12, 1.34 + .12, y)
    return {'thumbL': thumb, 'tipL': (1 - thumb) * t, 'fingerL': (1 - thumb) * (f - t), 'handL': (1 - thumb) * (1 - f)}


def arm_parts():
    add('forearm', 'chitin', forearm, (-.045, -.035, -.06), (.045, .155, .04), .0021, 4500, lambda p: chitin(p, .40 + .16 * step(.10, .0, p[:, 1]) - .30 * step(-.028, -.04, p[:, 2]), 1), 'foreL', True, 'foreL')
    add('bracer', 'leather', bracer, (-.04, .05, -.04), (.04, .145, .04), .0018, 3000, lambda p: blend(linear('#3a2013')[None], linear('#5d3a22')[None], np.clip(.5 + .6 * noise(p, .03, 103), 0, 1)), 'foreL', True, 'foreL')
    add('hand', 'chitin', hand, (-.8, -.35, -.55), (1.2, 2, .5), .055, 5000, lambda p: chitin(p * .05, .36 - .16 * step(1.2, 1.7, p[:, 1]), 2), hand_w, True, 'handL', D['hand'])


# ------------------------------------------------------------------ head (in units of half its height)

H = .088
EYE = dict(c=(.500, .150, .470), r=(.235, .375, .265), yaw=.72, pitch=-.10, roll=-.30)


def eye_shape(q, grow=1.):
    return turned(q, EYE['c'], tuple(a * grow for a in EYE['r']), EYE['yaw'], EYE['pitch'], EYE['roll'])[0]


GROOVES = [[(0, 1.0, -.10), (0, .84, .38), (0, .52, .74)], [(0, .52, .74), (.13, .30, .86), (.17, .0, .86), (.24, -.30, .80)], [(0, -.47, .92), (.20, -.44, .84), (.36, -.36, .66)],
           [(.84, .55, -.25), (.50, .92, -.40), (0, 1.04, -.48)], [(.80, -.1, -.40), (.62, .74, -.72), (0, .90, -.86)]]


def head(p):
    q = flip(p)
    d = smin(ellipsoid(q, (0, .25, -.14), (.75, .72, .88)), ellipsoid(q, (0, -.18, -.32), (.52, .62, .52)), .25)
    d = smin(d, tube(q, [(0, .16, .28), (0, -.36, .44), (0, -.74, .52)], (.56, .40, .25), .2), .22)
    d = smin(d, ellipsoid(q, (.40, -.30, .20), (.24, .40, .40)), .16)                                                          # cheeks
    d = smin(d, tube(q, [(.09, .27, .80), (.40, .53, .66), (.70, .50, .28), (.80, .30, -.05)], (.055, .085, .085, .03), .05), .09)      # brows that frown
    d = smin(d, tube(q, [(.30, -.16, .66), (.58, -.24, .46), (.74, -.02, .18)], (.04, .055, .04), .05), .08)
    d = smax(d, -eye_shape(q, 1.07), .03)
    for line, depth in zip(GROOVES, (.045, .035, .055, .040, .040)):                                                             # where the plates of the skull meet
        d = d + dent(q, line, .034, depth)
    d = smin(d, tube(q, [(.10, .66, .66), (.20, .94, .10), (.16, .98, -.40)], (.02, .045, .02), .05), .10)                        # two low ridges over the crown
    socket = V3(.235, .47, .775)
    d = smin(d, ring(q, socket, K.unit(V3(.22, .62, .75)), .085, .036), .04)
    d = smax(d, -ellipsoid(q, socket, (.07, .07, .07)), .02)
    return d


def head_colour(p):
    q = flip(p)
    light = .31 + .09 * step(.1, .7, q[:, 2]) - .20 * step(.0, -.8, q[:, 2]) - .14 * step(.55, 1.0, q[:, 1])
    light = light + .22 * np.exp(-(tube(q, [(0, -.47, .92), (.20, -.44, .84), (.36, -.36, .66)], 0) / .07) ** 2) + .24 * step(.20, .06, np.linalg.norm(q - V3(.235, .47, .775), axis=1))
    lines = np.min([tube(q, a, 0) for a in GROOVES], 0)
    return chitin(p * .09, light - .18 * step(.10, .0, eye_shape(q)) - .30 * np.exp(-(lines / .035) ** 2), 3)


def labrum(p):
    q = flip(p)
    d = smin(ellipsoid(q, (0, -.62, .74), (.24, .17, .10)), ellipsoid(q, (.10, -.74, .735), (.12, .11, .07)), .04)
    return d + dent(q, [(0, -.55, .9), (0, -.95, .88)], .03, .02)


def jaw(p):
    d = tube(p, [(.46, -.44, .40), (.50, -.70, .62), (.38, -.92, .84), (.16, -1.03, .95), (-.05, -1.06, .97)], (.18, .165, .125, .07, .012), .06)
    d = d + dent(p, [(.62, -.55, .55), (.58, -.80, .74), (.40, -1.0, .90)], .03, .022)
    for a, r in (((.24, -.93, .92), .05), ((.34, -.86, .84), .05)):
        d = smin(d, capsule(p, a, np.array(a) + (-.10, .05, .03), r, .008), .03)
    return d


def palp(p):
    pts = [(.38, -.66, .34), (.56, -.92, .46), (.60, -1.16, .64), (.50, -1.30, .86)]
    d = tube(p, pts, (.060, .050, .046, .060), .0)
    for a in pts[1:3]:
        d = smin(d, np.linalg.norm(p - V3(*a), axis=1) - .062, .02)
    pts = [(.24, -.80, .40), (.30, -1.02, .54), (.24, -1.14, .70)]
    return np.minimum(d, tube(p, pts, (.045, .038, .044), .0))


def head_parts():
    def part(name, material, f, lo, hi, h, target, colour, mirror=False, bone='head'):
        add(name, material, f, lo, hi, h, target, colour, bone, mirror, 'head', H)
    part('head', 'chitin', head, (-1, -1.1, -1.15), (1, 1.15, 1.1), .030, 16000, head_colour)
    part('labrum', 'chitin', labrum, (-.35, -1, .55), (.35, -.4, .95), .022, 1200, lambda p: chitin(p * .09, .40 - .25 * step(-.62, -.85, p[:, 1]), 4))
    part('jaw', 'chitin', jaw, (-.12, -1.2, .1), (.8, -.2, 1.15), .022, 2200, lambda p: chitin(p * .09, .30 - .30 * step(.40, .16, p[:, 0]), 5), True, 'jawL')
    part('palp', 'chitin', palp, (.1, -1.45, .2), (.75, -.5, 1), .018, 1400, lambda p: chitin(p * .09, .55, 6), True, 'jawL')
    u, w = np.meshgrid(np.linspace(0, 2 * np.pi, 25), np.linspace(.0, np.pi * .62, 11))                                          # only what shows of it
    ball = np.stack([np.cos(u) * np.sin(w), np.sin(u) * np.sin(w), np.cos(w)], -1).reshape(-1, 3) * EYE['r']
    m = turned(np.zeros((1, 3), np.float32), (0, 0, 0), (1, 1, 1), EYE['yaw'], EYE['pitch'], EYE['roll'])[1]
    v = ball @ m.T + np.array(EYE['c'])
    i, j = (a.ravel() for a in np.meshgrid(np.arange(10), np.arange(24), indexing='ij'))
    a = i * 25 + j
    t = np.concatenate([np.stack([a, a + 25, a + 26], 1), np.stack([a, a + 26, a + 1], 1)])
    n = K.unit_rows(ball / np.array(EYE['r']) ** 2) @ m.T
    flat = (ball / EYE['r'])[:, :2]
    put('eye', 'eye', None, None, (v.astype(np.float32), t.astype(np.int32), n.astype(np.float32)), 'head', True, 'head', H, uv=flat * .5 + .5)     # the place on the eye, for the facets


# ------------------------------------------------------------------ what hangs from the belt

REEL = V3(.118, .497, -.012)


def reel_parts():
    X = V3(1, 0, 0)
    flange = lambda p: np.minimum(np.minimum(disc(p, .0), disc(p, .027)), rod(p, REEL - X * .004, REEL + X * .031, .0085))

    def disc(p, x):
        c = REEL + X * (x + .0)
        d = rod(p, c - X * .0016, c + X * .0016, .0365, .0008)
        q = p - c
        a = np.arctan2(q[:, 1], q[:, 2])
        rr = np.hypot(q[:, 1], q[:, 2])
        k = (a + .3) / (2 * np.pi / 6)
        k = (k - np.round(k)) * 2 * np.pi / 6
        hole = np.hypot(rr * np.cos(k) - .0225, rr * np.sin(k)) - .0068
        return np.minimum(smax(d, -hole, .0008), ring(p, c, X, .0362, .0020))
    add('flange', 'steel', flange, REEL + (-.01, -.042, -.042), REEL + (.036, .042, .042), .0013, 4200, '#8d9196', 'reelL', mirror=True)
    add('wire', 'wire', lambda p: np.maximum(np.linalg.norm((p - REEL)[:, 1:], axis=1) - .0275 - .0009 * np.cos((p[:, 0] - REEL[0]) * 2 * np.pi / .0030), np.abs(p[:, 0] - REEL[0] - .0135) - .0118),
        REEL + (-.003, -.034, -.034), REEL + (.03, .034, .034), .00085, 4200, '#9aa0a5', 'reelL', mirror=True)

    def house(p):                                                                                                               # bracket, motor and the muzzle the line leaves by
        d = box(p, REEL + (-.007, .006, .0), (.0042, .034, .017), .002)
        d = np.minimum(d, rod(p, REEL + (-.002, .0, -.040), REEL + (.029, .0, -.040), .0125, .002))
        d = np.minimum(d, box(p, REEL + (-.004, .0, -.030), (.006, .012, .016), .002))
        a, n = REEL + (.0135, .031, .026), K.unit(V3(.05, .35, .93))
        d = np.minimum(d, rod(p, a - n * .012, a + n * .022, .0078, .0012))
        d = np.minimum(d, rod(p, a + n * .018, a + n * .027, .0098, .0015))
        d = smax(d, -rod(p, a + n * .01, a + n * .04, .0048, .0002), .0006)
        return np.minimum(d, box(p, REEL + (.004, .030, .016), (.012, .004, .012), .0015))
    add('house', 'gun', house, REEL + (-.018, -.05, -.06), REEL + (.04, .06, .07), .0014, 4200, '#3d4145', 'reelL', mirror=True)
    add('bolt', 'brass', lambda p: np.minimum(rod(p, REEL + X * .029, REEL + X * .0345, .0062, .001), rod(p, REEL + (.027, 0, -.040), REEL + (.0315, 0, -.040), .0075, .001)),
        REEL + (.02, -.02, -.055), REEL + (.04, .02, .02), .0011, 700, '#b0813a', 'reelL', mirror=True)

    def bottle(p):                                                                                                              # the gas: a soda charger on each side of the back
        a, n = V3(.032, .468, -.101), K.unit(V3(.16, .97, -.10))
        d = smin(capsule(p, a, a + n * .060, .0155), capsule(p, a + n * .066, a + n * .088, .0052), .012)
        return np.minimum(d, rod(p, a + n * .084, a + n * .094, .0078, .001))
    add('bottle', 'steel', bottle, (.005, .44, -.13), (.08, .59, -.07), .0019, 1800, '#a7adb2', 'hip', mirror=True)
    add('strap', 'leather', lambda p: np.maximum(np.abs(capsule(p, V3(.032, .468, -.101), V3(.032, .468, -.101) + K.unit(V3(.16, .97, -.10)) * .060, .0155) - .0015) - .0012,
        np.minimum(np.abs(p[:, 1] - .482), np.abs(p[:, 1] - .514)) - .0042), (.005, .46, -.13), (.07, .53, -.07), .0015, 1800, '#2a170e', 'hip', mirror=True)
    hose = [V3(.0475, .560, -.110), V3(.062, .575, -.108), V3(.084, .562, -.090), V3(.100, .532, -.058), V3(.108, .505, -.018)]
    line = lambda n: np.stack([K.spline(np.arange(5), [h[i] for h in hose], np.linspace(0, 4, n)) for i in range(3)], 1)
    put('hose', 'rubber', outward(*K.bar(line(25), .0036, 10)), '#15130f', shell(*K.bar(line(11), .0036, 6)), 'hip', True)


def small_parts():
    def front(y, off=0.0):                                                                                                      # where the chest is at this height
        z = np.linspace(0, .14, 400)
        p = np.stack([np.zeros(400), np.full(400, y), z], 1).astype(np.float32)
        return float(z[np.argmin(np.abs(vest(p) - off))])
    face = lambda y: K.unit(V3(0, front(y - .01) - front(y + .01), .02))

    def button(p, c, n, r):
        d = rod(p, c - n * .001, c + n * .0022, r, .0012)
        q = p - c
        side = np.cross(V3(0, 1, 0), n).astype(np.float32)
        up = np.cross(n, side).astype(np.float32)
        a, b = q @ side, q @ up
        d = d + .0009 * step(r * .78, r * .70, np.hypot(a, b)) * (q @ n > 0)
        return np.maximum(d, -(np.hypot(np.abs(a) - r * .25, np.abs(b) - r * .25) - r * .13))
    ys = (.580, .613, .646, .679)
    spots = [(V3(.0005, y, front(y)), face(y)) for y in ys]
    add('buttons', 'horn', lambda p: np.min([button(p, c, n, .0068) for c, n in spots], 0), (-.012, .565, .05), (.012, .695, .11), .0009, 3600, '#d8c7a0', trunk)

    bx = front(.541) + .010
    def buckle(p):                                                                                                              # a network socket
        q = p - V3(.0, .541 + .07 * bx, bx)
        d = smax(box(q, (0, 0, 0), (.0225, .0165, .0045), .002), -box(q, (0, -.001, .004), (.0155, .0080, .0045), .0006), .0006)
        d = np.maximum(d, -box(q, (0, .0085, .004), (.0070, .0035, .0045), .0005))
        for i in range(8):
            d = np.minimum(d, box(q, (-.0112 + i * .0032, -.0015, .0012), (.0008, .0062, .0016), .0002))
        return d
    add('buckle', 'brass', buckle, (-.03, .52, bx - .01), (.03, .575, bx + .012), .0009, 3600, '#a87b3a', 'hip')

    def pouch(p):
        q = p - V3(-.060, .512, .072)
        c, s = np.cos(-.62), np.sin(-.62)
        q = np.stack([c * q[:, 0] - s * q[:, 2], q[:, 1], s * q[:, 0] + c * q[:, 2]], 1).astype(np.float32)
        d = box(q, (0, 0, 0), (.020, .023, .012), .006) - .001 * noise(p, .02, 7)
        flap = box(q, (0, .012, .002), (.0215, .0135, .0130), .005)
        return np.minimum(d, flap)
    add('pouch', 'leather', pouch, (-.10, .48, .03), (-.02, .55, .11), .0017, 2200, '#4c2c19', 'hip')


# ------------------------------------------------------------------ wing cases

def case(U, N):
    c, size = D['chest'], D['wingCase']
    u, t = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, U + 1), np.linspace(0, 1, N + 1)))
    prof = (1 - t ** 2.6) ** .72
    a = -.05 + u * 1.22 * prof + .05 * t
    rib = np.cos(u * 15 * np.pi) * np.minimum(1, t * 6) * np.minimum(1, (1 - t) * 8) * prof
    r = c * (.84 - .10 * t + .20 * np.sin(np.pi * np.minimum(1, t * 1.05)) + .012 * rib)
    v = np.stack([r * np.sin(a) * 1.02, -t * size, -r * np.cos(a) + .18 * c], 1)
    n = np.stack([np.sin(a), 0 * a, -np.cos(a)], 1)
    i, j = (x.ravel() for x in np.meshgrid(np.arange(N), np.arange(U), indexing='ij'))
    q = i * (U + 1) + j
    f = np.concatenate([np.stack([q, q + 1, q + U + 2], 1), np.stack([q, q + U + 2, q + U + 1], 1)])
    m = len(v)
    rim = np.concatenate([np.arange(U + 1), np.arange(1, N + 1) * (U + 1) + U, np.arange(U - 1, -1, -1) + N * (U + 1), np.arange(N - 1, 0, -1) * (U + 1)])
    nxt = np.roll(rim, -1)
    faces = np.concatenate([f[:, ::-1], f + m, np.stack([rim, nxt, nxt + m], 1), np.stack([rim, nxt + m, rim + m], 1)])
    edge = np.minimum(np.minimum(u * 9, (1 - u) * 9), (1 - t) * 14)
    light = .40 + .16 * step(1.4, .0, edge) - .16 * t + .05 * rib
    col = chitin(v.astype(np.float32), light, 8)
    return np.concatenate([v, v - n * .0032]).astype(np.float32), faces.astype(np.int32), np.concatenate([col, col * .5])


def cases():
    v, t, c = outward(*case(44, 44))
    put('case', 'chitin', (v, t), c, shell(*case(12, 16)[:2]), 'caseL', True, 'caseL')


def wings():
    size, U, N = D['wing'], 8, 16
    u, t = (a.ravel() for a in np.meshgrid(np.linspace(0, 1, U + 1), np.linspace(0, 1, N + 1)))
    half = .088 * np.sin(np.pi * np.clip(t, 0, 1) ** .62) ** .62 + .008 * (1 - t)                                                  # a long paddle, rounder towards the tip
    k = (u * 2 - 1) * half + .020 * np.sin(np.pi * t)
    along_, across = np.array([np.cos(.55), -np.sin(.55), 0]), np.array([-np.sin(.55), -np.cos(.55), 0])
    v = (along_ * (t * size * 1.05)[:, None] + across * k[:, None] + np.array([0, 0, 1]) * (.010 * np.cos(u * 14) * np.sin(np.pi * t) - .05 * t ** 2)[:, None]).astype(np.float32)
    put('wing', 'wing', None, None, shell(*K.sheet(v.reshape(N + 1, U + 1, 3))), 'wingL', True, 'wingL', uv=np.stack([u, t], 1))


def antennae():
    def tube_(n, sides):
        line = np.array(DATA['chains']['antennaL'], np.float32)
        at = np.linspace(0, len(line) - 1, n)
        c = np.stack([K.spline(np.arange(len(line)), line[:, i], at) for i in range(3)], 1)
        k = np.linspace(0, 1, n)
        r = (.0052 * (1 - k) ** .6 + .0012) * (1 + .10 * np.cos(np.arange(n) * np.pi) * (sides > 6))
        r[k < .03] *= 1.35
        return outward(*K.bar(c, r, sides), k)
    v, t, k = tube_(180, 10)
    a, b, _ = tube_(30, 5)
    k2 = np.repeat(np.linspace(0, 1, 30), 5) * 8

    def chained(_):                                                                                                             # every vertex follows the two nearest links
        s = np.clip(k2 - .5, 0, 7)
        i = s.astype(int)
        return {f'antennaL{j}': np.where(i == j, 1 - (s - i), 0) + np.where(np.minimum(7, i + 1) == j, s - i, 0) for j in range(8)}
    put('antenna', 'chitin', (v, t), linear('#3a140a') + (linear('#a3562a') - linear('#3a140a')) * np.repeat(k, 10)[:, None], shell(a, b), chained, True)


def cowl():
    """The cloak is gathered round the neck in thick folds."""
    def f(p):
        d = None
        for i, (up, out, r, lean) in enumerate(((.000, .000, .0175, .0), (-.016, .012, .0165, .006), (.014, -.010, .0135, -.004))):
            a = np.linspace(-np.pi, np.pi, 33)[:-1]
            x = (.066 + out) * np.sin(a) * (1 + .05 * np.sin(3 * a + i))
            z = -.004 + (.060 + out + .018 * (np.cos(a) > 0) * np.cos(a)) * np.cos(a)
            y = .783 + up - .034 * np.maximum(0, np.cos(a)) ** 1.5 + .010 * np.maximum(0, -np.cos(a)) + .0035 * np.sin(2.3 * a + 2 * i) + lean * np.cos(a)
            pts = np.stack([x, y, z], 1).astype(np.float32)
            e = tube(p, list(pts) + [pts[0]], r, .004)
            d = e if d is None else smin(d, e, .007)
        a = np.arctan2(p[:, 0], p[:, 2])
        return d - .0032 * creases(p, (.2, 1, .2), .017, 111) - .0022 * np.sin(a * 13 + 60 * p[:, 1]) * step(.5, 1.2, np.abs(a))
    wool = lambda p: blend(linear('#1f3a24')[None], linear('#375a38')[None], np.clip(.5 + .5 * noise(p, .05, 112), 0, 1))
    add('cowl', 'wool', f, (-.12, .70, -.12), (.12, .83, .13), .0032, 8000, wool, lambda p: {'chest': 1 - .45 * step(.77, .81, p[:, 1]), 'neck': .45 * step(.77, .81, p[:, 1])})
    z = np.linspace(.02, .16, 600)
    line = f(np.stack([0 * z, 0 * z + .736, z], 1).astype(np.float32))
    c, n = V3(.0, .736, z[np.flatnonzero(line < 0)[-1]] + .001 if (line < 0).any() else .10), K.unit(V3(.0, .10, 1))

    def brooch(p):                                                                                                              # a shirt button
        q = p - c
        side, up = V3(1, 0, 0), np.cross(n, V3(1, 0, 0)).astype(np.float32)
        a, b = q @ side, q @ up
        r = np.hypot(a, b)
        d = rod(p, c - n * .002, c + n * .003, .0165, .0014) + .0016 * step(.0125, .0110, r) * (q @ n > 0)
        return np.maximum(d, -(np.hypot(np.abs(a) - .0042, np.abs(b) - .0042) - .0021))
    add('brooch', 'horn', brooch, c - .022, c + .022, .0010, 1800, '#cbb78d', 'chest')
    thread = [(s1 * .0042, s2 * .0042) for s1, s2 in ((-1, -1), (1, 1), (1, -1), (-1, 1))]
    up = np.cross(n, V3(1, 0, 0))
    for (x1, y1), (x2, y2) in ((thread[0], thread[1]), (thread[2], thread[3])):
        t = np.linspace(0, 1, 9)
        pts = c + np.outer(x1 + (x2 - x1) * t, V3(1, 0, 0)) + np.outer(y1 + (y2 - y1) * t, up) + np.outer(.0005 + .0030 * np.sin(np.pi * t) ** .5, n)
        v, f = K.bar(pts, .0011, 7)
        put('thread', 'wool', outward(v, f), '#7a1f16', shell(*K.bar(pts[::4], .0011, 4)), 'chest')


if __name__ == '__main__':
    for make in (trunk_parts, arm_parts, head_parts, reel_parts, small_parts, cases, wings, antennae, cowl):
        make()
    np.savez(HERE / 'model.npz', high=np.array(HIGH, dtype=object), low=np.array(LOW, dtype=object), bones=np.array(BONES))
    print('to bake', sum(len(p['t']) for p in HIGH), 'in the game', sum(len(p['t']) for p in LOW), 'triangles')
