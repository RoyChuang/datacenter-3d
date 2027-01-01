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
BUDGET = dict(shirt=700, vest=4400, trousers=3200, boot=1400, sole=420, belt=800, sash=700, upper=1300, forearm=1000, bracer=560, cuff=420, fist=1700, palm=1500, head=3200, labrum=240, jaw=300, palp=420,
              flange=1000, wire=260, house=760, bolt=120, bottle=320, strap=220, buttons=480, buckle=520, pouch=340, cowl=2600, brooch=340)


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


SHOULDER = AT['upperL']
LEG = [AT['thighL'], AT['shinL'], AT['footL']]
A1, L1, L2 = D['arm'][0], D['leg'][0], D['leg'][1]
leg_w = lambda p: along(p, LEG, ['thighL', 'kneeL', 'shinL'], (-.02, .085), mask=lambda p: step(-.004, .02, p[:, 0]))

# ------------------------------------------------------------------ trunk and clothes

#        y     centre front  back   half   roundness
TORSO = [(.400, .000, .052, .058, .085, 2.3), (.470, .000, .065, .069, .097, 2.3), (.505, .000, .064, .066, .093, 2.3), (.545, .001, .061, .059, .081, 2.3), (.585, .003, .063, .058, .083, 2.35),
         (.630, .005, .071, .066, .098, 2.4), (.680, .006, .074, .074, .115, 2.5), (.715, .005, .074, .077, .124, 2.5), (.745, .001, .069, .073, .123, 2.4), (.772, -.003, .054, .059, .100, 2.2),
         (.792, -.004, .043, .047, .058, 2.0), (.805, -.002, .037, .039, .041, 2.0), (.850, .004, .034, .035, .037, 2.0)]


def torso(p):
    return loft(p[:, 2], p[:, 0], p[:, 1], TORSO)


def chest(p):
    """The trunk with what bulges through the clothes: breast, neck to shoulder, and the sides of the back."""
    q = flip(p)
    x, y, z = q.T
    d = smin(torso(p), turned(q, (.056, .709, .048), (.060, .037, .049), .25, .10, .20)[0], .008)
    d = smin(d, capsule(q, (.02, .800, -.014), (.130, .764, -.010), .023, .019), .022)
    d = smin(d, turned(q, (.095, .694, -.022), (.033, .084, .044), 0, 0, -.20)[0], .02)
    d = smin(d, ellipsoid(q, SHOULDER + V3(-.022, 0, 0), (.050, .054, .050)), .012)                                            # what the arms grow out of
    d = d + .0075 * np.exp(-(x / .0080) ** 2) * (z > 0) * step(.645, .675, y) * step(.755, .730, y)                              # down the middle of the breast
    return d + .0045 * np.exp(-(x / .009) ** 2) * (z <= 0) * step(.56, .60, y)                                                  # and of the back


def depth(f, x, y):
    """How far ahead the surface of f is, at this place on the front."""
    z = np.linspace(0, .16, 400)
    return float(z[np.argmin(np.abs(f(np.stack([np.full(400, x), np.full(400, y), z], 1).astype(np.float32))))])


def shirt(p):
    """Only its collar and the armholes show: the sleeves are off."""
    return chest(p) - .001 - .0016 * creases(p, (.5, .8, .1), .016, 9)


SIX = [(.0235, .6475, .0205, .0150), (.0235, .6130, .0200, .0155), (.0225, .5785, .0185, .0150)]  # the belly: across, up, half width, half height
RIBS = [(.069, .640, .0270, .0122), (.067, .612, .0260, .0118), (.064, .586, .0250, .0115)]  # and beside it


TILT = np.array([[np.cos(.30), 0, np.sin(.30)], [0, 1, 0], [-np.sin(.30), 0, np.cos(.30)]], np.float32)  # either half of the belly faces a little outwards
SIX, RIBS = ([(*a, depth(chest, a[0], a[1]) + .0085) for a in row] for row in (SIX, RIBS))


def vest(p):
    x, y, z = p.T
    q = flip(p)
    ax = q[:, 0]
    d = chest(p) - .0085
    belly = np.min([box(q @ TILT, V3(cx, cy, cz - .0070) @ TILT, (rx, ry, .0125), .0105) for cx, cy, rx, ry, cz in SIX], 0)
    ribs = np.min([turned(q, (cx, cy, cz - .0075), (rx, ry, .0140), .30, 0, -.50)[0] for cx, cy, rx, ry, cz in RIBS], 0)
    d = smin(smin(d, ribs + (z < 0) * 1., .005), belly + (z < 0) * 1., .0035)
    flare = step(.525, .46, y)
    d = d - .006 * flare
    d = d - .0014 * creases(p, (0, 1, .15), .026, 21) * np.exp(-((y - .565) / .030) ** 2) - .0010 * creases(p, (.5, .8, 0), .034, 22) * step(.62, .70, y)
    d = smax(d, -capsule(q, SHOULDER + V3(.010, -.008, 0), SHOULDER + V3(.10, -.008, 0), .0480), .004)
    d = smax(smax(d, np.minimum((y - .712) * .62 - ax, z), .003), .050 - np.hypot(ax, z + .006), .003)
    hem = .438 + .030 * step(.034, .0, ax) * (z > 0) + .018 * step(.02, .075, ax) - .016 * (z < 0) * step(.06, .02, ax)
    d = np.maximum(d, hem - y)
    d = np.maximum(d, np.where((z < 0) & (y < .50), step(.50, .44, y) * .006 - ax, -1))
    edge = (x - .011) * (z > 0) + (z <= 0)
    d = d + .0022 * step(.0, .0012, edge) * (z > 0)                                                                             # one side laps over the other
    d = d + .0009 * np.exp(-((x - .0065) / .0009) ** 2) * (z > 0)                                                          # seam along the edge
    seam = np.exp(-((ax - .086 - .22 * (y - .60)) / .0012) ** 2)
    return d + .0011 * seam


def vest_colour(p):
    x, y, z = p.T
    worn = np.clip(.5 + .5 * noise(p, .07, 31) + .25 * noise(p, .02, 32), 0, 1)
    c = blend(linear('#3a2013')[None], linear('#6b4226')[None], worn)
    return c * (1 - .35 * step(.50, .44, y))[:, None]


def trousers(p):
    q = flip(p)
    x, y, z = q.T
    d, s = limb(q, LEG, (-.05, .0, .06, .13, .20, L1, L1 + .014, L1 + .032, L1 + .048, L1 + .2), (.056, .060, .0605, .055, .0485, .0465, .0470, .0440, .0395, .030))
    thigh = (q - LEG[0]) @ ROT['thighL']
    for c, r in (((.000, .104, .037), (.025, .092, .035)), ((-.033, .128, .014), (.030, .088, .038)), ((.023, .188, .026), (.024, .042, .028))):      # the three heads of it
        d = smin(d, ellipsoid(thigh, c, r), .006)
    fold = .9 * creases(q, LEG[1] - LEG[0], .030, 41) * step(.10, .20, s) + 1.0 * creases(q, (0, 1, .1), .016, 42) * np.exp(-((s - L1 - .006) / .018) ** 2) + .8 * creases(q, (.7, .7, .2), .030, 43) * step(.09, -.02, s)
    d = d - .0040 * fold * step(L1 + .036, L1 + .020, s) - .0016 * noise(q, .05, 45)
    d = d - .0030 * np.exp(-((s - L1 - .012) / .011) ** 2)
    top = np.maximum(chest(p) - .002 - .002 * creases(p, (.6, .7, 0), .03, 44) * step(.50, .44, y), y - .53)
    d = smin(d, top, .022)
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


STOUT = 1.14  # the feet


def boot(p):
    """Left leg, world frame."""
    d, s = limb(p, [LEG[1], LEG[2]], (.02, .05, .09, .14, .19, .225, .26), (.0490, .0475, .0475, .0410, .0335, .0325, .034))
    axis = (LEG[2] - LEG[1]) / L2
    d = d - .0022 * creases(p, axis, .019, 61) * step(.13, .20, s) - .0012 * creases(p, axis, .03, 62) * step(.06, .12, s) * step(.17, .12, s)
    d = np.maximum(d, .036 - s)
    cuff = np.maximum(limb(p, [LEG[1], LEG[2]], (.02, .07, .09), (.0545, .0520, .0505))[0], np.maximum(.030 - s, s - (.064 + .010 * np.abs(p[:, 0] - LEG[1][0]) / .04)))
    f = (p - LEG[2] * V3(1, 0, 1)) / STOUT
    x, y, z = f.T
    foot = smin(ellipsoid(f, (0, .034, -.008), (.029, .036, .036)), tube(f, [(0, .048, .004), (.001, .034, .042), (.002, .022, .072)], (.029, .0255, .022), .01), .016)
    foot = smin(foot, ellipsoid(f, (.003, .020, .076), (.0305, .0205, .036)), .014)
    foot = smin(foot, ellipsoid(f, (0, .016, -.020), (.0255, .03, .028)), .012)
    foot = foot + .0011 * np.exp(-((z - .062 - .15 * np.abs(x)) / .0013) ** 2) * step(.012, .02, y)                            # toe cap
    foot = foot - .0016 * creases(f, (0, .3, 1), .016, 63) * step(.02, .035, z) * step(.064, .05, z) * step(.02, .03, y)
    foot = smax(foot, .007 - y, .003) * STOUT
    d = smin(d, foot, .018)
    return smin(d, cuff, .0015)


def sole(p):
    x, y, z = ((p - LEG[2] * V3(1, 0, 1)) / STOUT).T
    x = x - .0015
    toe, heel = (np.hypot(x / .0345, (z - .072) / .043) - 1) * .0345, np.hypot(x, z + .019) - .0268                              # round at both ends
    out = np.minimum(np.minimum(toe, heel), np.maximum(np.abs(x) - K.spline((-.019, .01, .035, .072), (.0268, .0255, .0275, .0345), z), np.maximum(-.019 - z, z - .072)))
    d = np.maximum(out, np.maximum(-y, y - .0095 - .005 * step(.085, .11, z)))
    d = np.maximum(d, np.where((z > -.012) & (z < .03), .0045 - y, -1))
    return (d + .0008 * (np.sin(z * 900) > .6) * (y < .006)) * STOUT


def boot_colour(p):
    _, s = limb(p, [LEG[1], LEG[2]], (0, 1), (0, 0))
    worn = np.clip(.45 + .5 * noise(p, .05, 71) + .3 * noise(p, .016, 72), 0, 1)
    c = blend(linear('#351a10')[None], linear('#6a3a20')[None], worn)
    return blend(c, linear('#82705a')[None], .5 * step(.045, .0, p[:, 1]) * np.clip(.5 + .6 * noise(p, .03, 73), 0, 1))


def belt(p):
    y = p[:, 1] - .541 - .07 * p[:, 2] - .03 * p[:, 0]
    return smax(np.abs(chest(p) - .0135) - .0032, np.abs(y) - .0115, .0015) + .0007 * np.exp(-((np.abs(y) - .0085) / .0008) ** 2)


def sash(p):
    """A strap from the right shoulder to the left hip."""
    n = np.array([.74, .67, 0], np.float32) / np.hypot(.74, .67)
    t = (p - V3(-.012, .668, 0)) @ n
    return smax(np.abs(chest(p) - .0130) - .0026, np.maximum(np.abs(t) - .0095, .530 - p[:, 1]), .0015) + .0006 * np.exp(-((np.abs(t) - .0070) / .0007) ** 2)


def trunk_parts():
    add('shirt', 'linen', shirt, (-.22, .66, -.11), (.22, .82, .12), .0032, 5000, lambda p: blend(linear('#a8987a')[None], linear('#6f6049')[None], np.clip(.35 + .5 * noise(p, .05, 81), 0, 1)),
        trunk)
    add('vest', 'leather', vest, (-.17, .42, -.11), (.17, .84, .125), .0027, 16000, vest_colour, trunk)
    add('trousers', 'canvas', trousers, (-.23, .19, -.11), (.23, .55, .15), .0032, 14000, trousers_colour, lambda p: both(p, leg_w))
    add('boot', 'leather', boot, (.05, .005, -.08), (.21, .27, .16), .0026, 7500, boot_colour, lambda p: along(p, LEG, ['thighL', 'kneeL', 'shinL', 'footL'], (-.02, .0)), mirror=True)
    add('sole', 'rubber', sole, (.06, -.004, -.07), (.20, .025, .15), .0018, 1600, '#1a1310', 'footL', mirror=True)
    add('belt', 'leather', belt, (-.13, .51, -.1), (.13, .57, .1), .0016, 4500, '#2a170e', trunk)
    add('sash', 'leather', sash, (-.17, .52, -.12), (.17, .84, .13), .0016, 4500, '#3b2214', trunk)


def both(p, weights):
    """weights() knows the left side only."""
    left, right = weights(p), weights(p * MIRROR)
    out, l = {}, step(-.004, .004, p[:, 0])
    for side, w in ((l, left), (1 - l, right)):
        for k, a in w.items():
            k = other(k) if side is not l else k
            out[k] = out.get(k, 0) + a * side
    return out


# ------------------------------------------------------------------ arms: bare shell, leather from the forearm down

def groove(a, b, width):
    """1 where two bulges meet."""
    return np.exp(-((a - b) / width) ** 2)


def fibres(p, n, seed):
    """Fine ridges that run down a limb, 0..1."""
    return .5 + .5 * np.sin(np.arctan2(p[:, 0], p[:, 2]) * n + 2.2 * noise(p, .035, seed) + 14 * p[:, 1])


def muscles(p):
    """Frame of the upper arm: y from the shoulder to the elbow, z the inside of the bend, -x outwards. → the shape and its grooves"""
    x, y, z = p.T
    bone = loft(z, x, y, [(-.01, 0, .030, .032, .030, 2), (.05, .002, .034, .036, .034, 2.1), (.10, .002, .034, .036, .035, 2.1), (.135, .001, .030, .032, .033, 2.1), (A1, 0, .025, .029, .030, 2), (A1 + .012, 0, .020, .022, .024, 2)])
    shoulder = ellipsoid(p, (-.006, .020, 0), (.053, .074, .056))
    biceps, triceps, outer = ellipsoid(p, (.005, .100, .023), (.033, .052, .033)), ellipsoid(p, (.001, .092, -.023), (.040, .064, .033)), ellipsoid(p, (-.029, .122, .002), (.015, .042, .019))
    arm = smin(smin(smin(bone, biceps, .005), triceps, .005), outer, .004)
    deep = np.maximum(groove(biceps, triceps, .004) * step(.045, .07, y) * step(.160, .135, y), groove(shoulder, arm, .0035))
    for s in (-1, 1):                                                                                                           # the shoulder is three of them
        deep = np.maximum(deep, .8 * np.exp(-(tube(p, [(-.030, -.052, s * .020), (-.058, .010, s * .024), (-.042, .066, s * .008)], 0) / .0035) ** 2))
    return smin(shoulder, arm, .0025), deep


def upper(p):
    d, deep = muscles(p)
    return d + .0026 * deep - .0011 * fibres(p, 30, 121)


def forearm_shape(p):
    x, y, z = p.T
    d = loft(z, x, y, [(-.030, 0, .024, .026, .026, 2), (-.008, 0, .032, .034, .032, 2), (.025, .001, .035, .036, .038, 2.1), (.055, .001, .033, .034, .037, 2.1), (.09, 0, .027, .028, .031, 2.1), (.125, 0, .022, .023, .025, 2.1), (.138, 0, .020, .021, .023, 2)])
    return smin(d, ellipsoid(p, (.020, .032, .012), (.023, .054, .025)), .006)


def forearm(p):
    """Frame of the forearm: y from the elbow to the wrist, -z the outer edge."""
    x, y, z = p.T
    d = forearm_shape(p)
    d = d + .0035 * np.exp(-((y - .002 - .12 * np.abs(z)) / .0022) ** 2) - .0010 * fibres(p, 26, 122) * step(.005, .02, y)
    d = d + .0018 * np.exp(-((np.abs(x) - .014) / .0016) ** 2) * (z < 0) * step(.012, .03, y)
    for i, at in enumerate((.010, .027, .044)):                                                                                # the spines on a roach's shin
        for s in (-1, 1):
            a = V3(s * .010, at, -.030)
            d = smin(d, capsule(p, a, a + V3(s * .010, .014, -.021 + .002 * i), .0052, .0006), .004)
    return d


CHITIN = [linear(c) for c in ('#2e0d08', '#6e2312', '#a8481f', '#d08a45')]


def chitin(p, lightness, seed=0):
    """0 nearly black … 1 amber; speckled as a roach's shell is."""
    t = np.clip(lightness + .10 * noise(p, .035, 90 + seed) + .06 * noise(p, .011, 91 + seed), 0, 1) * 3
    i = np.clip(t.astype(int), 0, 2)
    c = np.stack(CHITIN)
    return (c[i] + (c[i + 1] - c[i]) * (t - i)[:, None]).astype(np.float32)


def bracer(p):
    y = p[:, 1]
    core = forearm_shape(p)
    d = smax(core - .0042 - .001 * creases(p, (0, 1, 0), .02, 101), np.maximum(.060 - y, y - .122), .002)
    for at in (.071, .091, .111):
        d = smin(d, smax(core - .0066, np.abs(y - at) - .0042, .001), .0006)
    return d


# The gloves, in the frame of the hand and in palm lengths: fingers towards +y, palm towards -z, thumb towards +x

def cuff(p):
    x, y, z = p.T
    d = loft(z, x, y, [(-.58, 0, .53, .55, .58, 2.1), (-.30, 0, .43, .45, .49, 2.1), (-.06, 0, .36, .38, .43, 2.2), (.20, 0, .30, .34, .42, 2.3)])
    d = d - .022 * creases(p, (0, 1, .1), .17, 131) * step(-.35, -.15, y)
    d = smin(d, smax(d - .030, np.abs(y + .525) - .045, .02), .01)                                                               # its hem
    d = smin(d, smax(d - .045, np.abs(y + .13) - .075, .02), .008)                                                               # a strap round the wrist
    d = np.minimum(d, smax(box(p, (-.10, -.13, .445), (.12, .105, .035), .02), -box(p, (-.10, -.13, .47), (.07, .055, .06), .01), .01))
    return d + .012 * np.exp(-((y + .455) / .012) ** 2)


FINGERS = [(-.395, .135), (-.135, .150), (.130, .152), (.385, .146)]  # little finger first: place across the hand, thickness


def fist(p):
    x, y, z = p.T
    d = loft(z, x, y, [(-.12, 0, .29, .30, .37, 2.3), (.15, -.01, .31, .34, .44, 2.5), (.50, -.03, .32, .40, .52, 2.8), (.80, -.05, .30, .40, .53, 2.9), (.93, -.07, .22, .33, .49, 2.7)])
    bar = None
    for i, (a, r) in enumerate(FINGERS):
        drop = (.07, .01, 0, .03)[i]                                                                                            # the knuckles stand in a bow
        k, m, e, c = V3(a, .88 - drop, .145 - .4 * drop), V3(a * .99, 1.0 - drop, -.44), V3(a * .97, .50, -.60), V3(a * .95, .40, -.34)
        f = smin(tube(p, [k, m, e, c], (r * 1.05, r * 1.0, r * .98, r * .9), .05), ellipsoid(p, k + V3(0, -.01, .035), (r * .98, .15, .125)), .05)
        for at, n in ((m + V3(0, .0, .22), (0, 0, 1)), (m * V3(1, .62, 1) + V3(0, .12, -.09), (0, 1, 0))):                        # leather folds at the joints
            f = f + .016 * np.exp(-(((p - at) @ V3(*n)) / .028) ** 2)
        bar = f if bar is None else smin(bar, f, .022)
    d = smin(d, bar, .05)
    thumb = tube(p, [(.34, .12, -.14), (.56, .44, -.40), (.44, .66, -.74), (.10, .64, -.80)], (.235, .185, .160, .140), .05)
    thumb = thumb + .018 * np.exp(-(((p - V3(.47, .62, -.70)) @ K.unit(V3(-.5, .1, -.3))) / .03) ** 2)
    d = smin(d, thumb, .035)
    back = (z > .05) * step(.14, .24, y) * step(.80, .66, y)
    for a in (-.265, 0, .258):                                                                                                   # three seams on the back of it
        d = d - .016 * np.exp(-((x - a * (.75 + .3 * y)) / .020) ** 2) * back
    return d - .014 * creases(p, (.2, 1, .2), .20, 132) * step(.45, .1, y)


def palm(p):
    x, y, z = p.T
    d = loft(z, x, y, [(-.12, 0, .29, .30, .37, 2.3), (.15, 0, .27, .32, .44, 2.5), (.55, .01, .23, .28, .53, 2.8), (.82, .01, .20, .22, .53, 2.8), (.94, .01, .15, .17, .49, 2.6)])
    for i, (a, r) in enumerate(FINGERS):
        long, lean = (.74, .96, 1.04, .94)[i], a * .62
        k = V3(a * 1.02, (.78, .86, .88, .84)[i], .02)
        at = lambda s, z_: k + V3(np.sin(lean) * s * long, np.cos(lean) * s * long, z_)
        f = tube(p, [k, at(.42, .03), at(.74, -.01), at(1.0, -.08)], (r * 1.1, r * 1.02, r * .96, r * .84), .05)
        for s in (.42, .74):
            f = f + .014 * np.exp(-(((p - at(s, 0)) @ V3(np.sin(lean), np.cos(lean), 0)) / .03) ** 2)
        d = smin(smin(d, f, .05), ellipsoid(p, k + V3(0, .02, .10), (r, .14, .11)), .05)
    d = smin(d, tube(p, [(.32, .12, -.08), (.68, .46, -.16), (.90, .72, -.16), (1.04, .98, -.12)], (.24, .185, .160, .135), .05), .06)
    d = smin(d, ellipsoid(p, (.30, .30, -.16), (.22, .30, .17)), .06)
    for a in (-.265, 0, .258):
        d = d - .016 * np.exp(-((x - a * (.75 + .3 * y)) / .020) ** 2) * (z > .05) * step(.14, .24, y) * step(.76, .62, y)
    return d - .014 * creases(p, (.2, 1, .2), .20, 132) * step(.45, .1, y)


def glove(p):
    """Dark leather, rubbed pale over the knuckles and along the back."""
    worn = np.clip(.40 + .45 * noise(p, .9, 133) + .25 * noise(p, .25, 134), 0, 1)
    c = blend(linear('#26150c')[None], linear('#56331d')[None], worn)
    return blend(c, linear('#8a6240')[None], .55 * np.exp(-((p[:, 1] - .90) / .13) ** 2) * step(.06, .24, p[:, 2]))


def shoulder_colour(p):
    deep = muscles(p)[1]
    return chitin(p, .36 + .13 * fibres(p, 30, 121) - .30 * deep + .08 * step(.0, -.05, p[:, 0]), 1)


def arm_parts():
    add('upper', 'chitin', upper, (-.085, -.075, -.085), (.07, A1 + .03, .085), .0024, 9000, shoulder_colour, 'upperL', True, 'upperL')
    add('forearm', 'chitin', forearm, (-.055, -.04, -.075), (.055, .165, .055), .0022, 6000, lambda p: chitin(p, .40 + .12 * fibres(p, 26, 122) + .10 * step(-.002, -.012, p[:, 1]) - .26 * np.exp(-((p[:, 1] - .002 - .12 * np.abs(p[:, 2])) / .0035) ** 2) - .30 * step(-.036, -.048, p[:, 2]), 1), 'foreL', True, 'foreL')
    add('bracer', 'leather', bracer, (-.05, .05, -.05), (.05, .13, .055), .0019, 3000, lambda p: blend(linear('#3a2013')[None], linear('#5d3a22')[None], np.clip(.5 + .6 * noise(p, .03, 103), 0, 1)), 'foreL', True, 'foreL')
    G = D['hand']
    add('cuff', 'leather', cuff, (-.75, -.65, -.75), (.75, .30, .75), .040, 3600, glove, 'handL', True, 'handL', G)
    add('fist', 'leather', fist, (-.75, -.2, -1.1), (.95, 1.3, .5), .036, 9000, glove, 'fistL', True, 'fistL', G)
    add('palm', 'leather', palm, (-1.0, -.2, -.5), (1.4, 2.2, .45), .040, 7000, glove, 'palmL', True, 'palmL', G)


# ------------------------------------------------------------------ head (in units of half its height)

H = D['skull']
EYE = dict(c=(.515, .235, .420), r=(.225, .400, .270), yaw=.80, pitch=-.06, roll=-.26)


def eye_shape(q, grow=1.):
    return turned(q, EYE['c'], tuple(a * grow for a in EYE['r']), EYE['yaw'], EYE['pitch'], EYE['roll'])[0]


SOCKET = V3(.235, .47, .775)  # of the feeler, see body.js
GROOVES = [[(0, 1.0, -.10), (0, .84, .38), (0, .58, .74)], [(0, .58, .74), (.30, .10, .80), (.33, -.28, .74)],                          # the fork on a roach's forehead
           [(0, -.34, .86), (.20, -.32, .82), (.38, -.24, .62)], [(0, -.60, .80), (.14, -.60, .78), (.28, -.56, .62)]]


def seams(q):
    """How far from where the plates meet behind: two bands that arch across."""
    x, y = q[:, 0], q[:, 1]
    return np.where(q[:, 2] < -.12, np.minimum(np.abs(y - .66 + .50 * x ** 2), np.abs(y - .34 + .55 * x ** 2)) * .9, 9)


def head(p):
    """A pear that stands on its tip: wide between the eyes, narrow at the mouth, rather flat in front."""
    q = flip(p)
    d = smin(smin(ellipsoid(q, (0, .30, .12), (.66, .64, .46)), ellipsoid(q, (0, .36, -.14), (.50, .60, .58)), .16), tube(q, [(0, .22, .24), (0, -.26, .38), (0, -.62, .46)], (.58, .43, .27), .2), .20)
    d = smin(d, ellipsoid(q, (.30, -.20, .22), (.24, .44, .38)), .14)                                                          # cheeks
    d = smax(d, (q - V3(0, .1, .80)) @ K.unit(V3(.20, -.02, 1)), .14)
    d = smin(d, tube(q, [(.10, .30, .78), (.40, .60, .62), (.60, .66, .24), (.60, .52, -.02)], (.05, .080, .070, .03), .05), .09)        # brows that frown
    d = smax(d, -eye_shape(q, 1.07), .03)
    d = smax(d, (q - V3(0, .20, -.56)) @ K.unit(V3(.10, .34, -1)), .22)                                                        # flat behind as well
    for line, deep in zip(GROOVES, (.040, .040, .050, .040)):                                                                    # where the plates of the skull meet
        d = d + dent(q, line, .032, deep)
    d = d + .038 * np.exp(-(seams(q) / .034) ** 2)
    d = smin(d, ring(q, SOCKET, K.unit(V3(.22, .62, .75)), .085, .036), .04)
    d = smax(d, -ellipsoid(q, SOCKET, (.07, .07, .07)), .02)
    return smin(d, ellipsoid(q, SPOT, (.050, .060, .035)), .012)


SPOT = V3(.115, .33, .795)  # a pale simple eye beside each feeler


def head_colour(p):
    q = flip(p)
    light = .30 + .30 * step(-.22, -.44, q[:, 1]) * step(.1, .5, q[:, 2]) - .14 * step(.10, .40, q[:, 1]) * step(.5, .1, q[:, 0]) * step(.2, .6, q[:, 2]) - .10 * step(.0, -.8, q[:, 2])
    light = light + .22 * step(.20, .06, np.linalg.norm(q - SOCKET, axis=1)) + .7 * step(.075, .045, np.linalg.norm(q - SPOT, axis=1))
    lines = np.minimum(np.min([tube(q, a, 0) for a in GROOVES], 0), seams(q))
    return chitin(p * .09, light - .18 * step(.10, .0, eye_shape(q)) - .26 * np.exp(-(lines / .035) ** 2), 3)


def labrum(p):
    q = flip(p)
    d = smin(ellipsoid(q, (0, -.72, .66), (.22, .17, .10)), ellipsoid(q, (.09, -.84, .655), (.11, .10, .07)), .04)
    return d + dent(q, [(0, -.66, .85), (0, -1.0, .80)], .03, .02)


def jaw(p):
    """Small, half hidden beside the lip."""
    d = tube(p, [(.28, -.50, .44), (.30, -.74, .54), (.17, -.95, .62), (.02, -1.0, .64)], (.13, .115, .08, .02), .05)
    return d + dent(p, [(.44, -.62, .50), (.36, -.86, .62)], .03, .018)


def palp(p):
    """The feelers of the mouth: a long pair that hangs out in front, and a short one between."""
    pts = [(.32, -.52, .42), (.56, -.66, .62), (.66, -.92, .82), (.54, -1.10, 1.02)]
    d = tube(p, pts, (.062, .054, .052, .074), .0)
    for a in pts[1:3]:
        d = smin(d, np.linalg.norm(p - V3(*a), axis=1) - .068, .02)
    d = smin(d, ellipsoid(p, pts[3], (.078, .10, .10)), .04)
    pts = [(.16, -.88, .52), (.22, -1.06, .68), (.16, -1.14, .84)]
    return np.minimum(d, tube(p, pts, (.045, .040, .050), .0))


def head_parts():
    def part(name, material, f, lo, hi, h, target, colour, mirror=False, bone='head'):
        add(name, material, f, lo, hi, h, target, colour, bone, mirror, 'head', H)
    part('head', 'chitin', head, (-1, -1.1, -1.15), (1, 1.15, 1.1), .030, 16000, head_colour)
    part('labrum', 'chitin', labrum, (-.35, -1.1, .45), (.35, -.5, .85), .020, 1200, lambda p: chitin(p * .09, .74 - .25 * step(-.80, -.98, p[:, 1]), 4))
    part('jaw', 'chitin', jaw, (-.12, -1.15, .2), (.6, -.3, .85), .018, 1600, lambda p: chitin(p * .09, .46 - .40 * step(.20, .06, p[:, 0]), 5), True, 'jawL')
    part('palp', 'chitin', palp, (.05, -1.3, .25), (.8, -.4, 1.2), .018, 1800, lambda p: chitin(p * .09, .78, 6), True, 'jawL')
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

REEL = V3(.126, .497, -.012)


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
    hose = [V3(.0475, .560, -.110), V3(.062, .575, -.108), V3(.090, .562, -.090), V3(.108, .532, -.058), V3(.116, .505, -.018)]
    line = lambda n: np.stack([K.spline(np.arange(5), [h[i] for h in hose], np.linspace(0, 4, n)) for i in range(3)], 1)
    put('hose', 'rubber', outward(*K.bar(line(25), .0036, 10)), '#15130f', shell(*K.bar(line(11), .0036, 6)), 'hip', True)


def small_parts():
    front = lambda y: max(depth(vest, x, y) for x in (-.006, 0, .006))
    face = lambda y: K.unit(V3(0, front(y - .01) - front(y + .01), .02))

    def button(p, c, n, r):
        d = rod(p, c - n * .001, c + n * .0022, r, .0012)
        q = p - c
        side = np.cross(V3(0, 1, 0), n).astype(np.float32)
        up = np.cross(n, side).astype(np.float32)
        a, b = q @ side, q @ up
        d = d + .0009 * step(r * .78, r * .70, np.hypot(a, b)) * (q @ n > 0)
        return np.maximum(d, -(np.hypot(np.abs(a) - r * .25, np.abs(b) - r * .25) - r * .13))
    ys = (.579, .613, .692)
    spots = [(V3(.0005, y, front(y)), face(y)) for y in ys]
    add('buttons', 'horn', lambda p: np.min([button(p, c, n, .0068) for c, n in spots], 0), (-.012, .565, .05), (.012, .695, .125), .0009, 3600, '#d8c7a0', trunk)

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
        q = p - V3(-.064, .512, .075)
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


# The top of the cloak lies in folds round the neck and up the back of the head, so that only the crown looks out.
# Each fold: height in front, at the side and behind; how far out at the side, in front and behind; how thick in front and behind
FOLDS = [(.752, .845, .893, .073, .076, .068, .0100, .0130), (.747, .822, .869, .089, .090, .088, .0165, .0175), (.737, .803, .839, .106, .099, .104, .0160, .0200),
         (.738, .796, .808, .120, .096, .108, .0120, .0200)]


def cowl():
    a = np.linspace(-np.pi, np.pi, 41)[:-1]
    ahead, behind, side = np.maximum(0, np.cos(a)), np.maximum(0, -np.cos(a)), np.sin(a)
    rings = []
    for i, (yf, ys, yb, xw, zf, zb, rf, rb) in enumerate(FOLDS):
        sag = .012 * behind ** 6 * (i > 0) + .0075 * np.sin(2 * a + 2.1 * i) * behind                                           # it hangs in loops, none like the next
        y = ys + (yf - ys) * ahead ** .75 + (yb - ys) * behind ** .9 - sag
        rings.append((np.stack([xw * side * (1 + .03 * np.sin(3 * a + i)), y, -.004 + zf * ahead - zb * behind], 1), rf + (rb - rf) * step(.3, -.6, np.cos(a))))

    def f(p):
        d = None
        for (c, r), after in zip(rings, rings[1:] + [None]):
            sets = [(c, r)] + ([((c + after[0]) / 2 * np.array([.93, 1, .93]), np.minimum(r, after[1]) * .68)] if after else [])   # and the cloth between two folds
            for pts, fat in sets:
                pts = pts.astype(np.float32)
                e = tube(p, list(pts) + [pts[0]], np.append(fat, fat[0]), .004)
                d = e if d is None else smin(d, e, .0035)
        return d - .0014 * creases(p, (.2, 1, .2), .026, 111)
    wool = lambda p: blend(linear('#1f3a24')[None], linear('#375a38')[None], np.clip(.5 + .5 * noise(p, .05, 112), 0, 1))

    def weights(p):                                                                                                             # the upper folds go with the head
        k, n = .6 * step(.835, .895, p[:, 1]), .45 * step(.77, .83, p[:, 1])
        return {'chest': (1 - n) * (1 - k), 'neck': n * (1 - k), 'head': k}
    add('cowl', 'wool', f, (-.16, .70, -.15), (.16, .93, .14), .0032, 12000, wool, weights)
    z = np.linspace(.02, .17, 600)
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
