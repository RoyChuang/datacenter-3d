"""Appliances and small things around the desks: air purifier, air cooler, tissue pack, headphones, paper bags and so on.

Same frame as models.py: front = +X, up = +Z, metres, standing on z = 0. Shapes follow the video, without its brands.
"""
import math

from mathutils import Matrix, Vector, noise

from desk_items import ALONG_X, ALONG_Y, Z, lathe, move, outline, slab
from models import Model, displaced, pillow, section, sweep

X, Y = Vector((1, 0, 0)), Vector((0, 1, 0))
UPRIGHT = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))  # a plate's x → up, its thickness → front


def light_source(m, near):
    """The face at `near` lends its light to the parts marked 1, which are too small to have their own."""
    m.bm.faces.ensure_lookup_table()
    face = min((f for f in m.bm.faces if f[m.probe] == 0), key=lambda f: (f.calc_center_median() - Vector(near)).length)
    face[m.probe] = -1


def patch(m, points, material):
    m.face([m.bm.verts.new(p) for p in points], material)


# ---------------- 電器 ----------------
def purifier():
    """Rounded-square tower, 36 cm: perforated front, louvred black top."""
    m = Model('purifier')
    w, h, e = 0.212, 0.36, 0.44
    ring = lambda size, z, soft=e, n=72: section(Vector((0, 0, z)), X, Y, size, size, soft, n)
    m.grid([ring(w - 0.028, 0), ring(w - 0.028, 0.0075)], 'dark', cap=False)
    m.grid([ring(w - 0.028, 0.006), ring(w - 0.012, 0.006), ring(w - 0.004, 0.009), ring(w, 0.016), ring(w + 0.001, h * 0.5), ring(w - 0.004, h - 0.012),
            ring(w - 0.007, h - 0.004), ring(w - 0.012, h - 0.0005), ring(w - 0.018, h), ring(w - 0.022, h - 0.0015), ring(w - 0.023, h - 0.012)], 'white', cap=False)
    # 上蓋：黑色凹盤、放射狀葉片、中央控制面板
    m.grid([ring(w - 0.0225, h - 0.006), ring(w - 0.03, h - 0.0075), ring(w - 0.034, h - 0.016), ring(0.09, h - 0.02, 0.8)], 'plastic', flat_caps=True, cap=False)
    m.grid([ring(0.09, h - 0.022, 0.8), ring(0.09, h - 0.006, 0.8), ring(0.086, h - 0.0035, 0.8), ring(0.07, h - 0.0035, 0.8)], 'plastic', flat_caps=True)
    light_source(m, (0, 0, h - 0.0035))
    m.mark = 1
    count = 44
    for i in range(count):
        a = 2 * math.pi * i / count
        rim = lambda t: (abs(math.cos(t)) ** (2 / e) + abs(math.sin(t)) ** (2 / e)) ** (-e / 2) * (w - 0.034) / 2
        inner, outer = (0.043, a), (rim(a + 0.3), a + 0.3)
        middle = ((inner[0] + outer[0]) / 2, a + 0.1)
        sweep(m, 'dark', [(q * math.cos(t), q * math.sin(t), h - z) for (q, t), z in ((inner, 0.0075), (middle, 0.007), (outer, 0.009))], [(0.011, 0.0022)], side=Z, e=0.5, n=6, steps=3)
    # 正面下半部的進氣孔
    surface = lambda y: (w + 0.001) / 2 * (1 - abs(2 * y / w) ** (2 / e)) ** (e / 2)
    size, step = 0.0019, 0.0078
    for j in range(20):
        for i in range(23):
            y, z = (i - 11) * step, 0.036 + j * step
            patch(m, [Vector((surface(y + s * size) + 0.0006, y + s * size, z + t * size)) for s, t in ((-1, -1), (1, -1), (1, 1), (-1, 1))], 'grey')
    m.mark = 0
    slab(m, 'inside', (0.022, 0.034, 0.0006), move(0.004, 0, h - 0.0036), 0.004, 0.0002)
    lathe(m, 'mint', [(0.002, 0), (0.002, 0.0005)], move(0.026, 0, h - 0.0036), 12)
    sweep(m, 'white', [(-0.09, 0.05, 0.02), (-0.118, 0.056, 0.012), (-0.117, 0.075, 0.0035), (-0.112, 0.1, 0.003), (-0.114, 0.118, 0.003)], [(0.005, 0.005)], n=8, e=1)
    return m.finish()


def air_cooler():
    """Tabletop evaporative cooler: slatted outlet, water gauge and a black control panel on top."""
    m = Model('airCooler')
    w, d, h = 0.2, 0.19, 0.385
    body = [(d - 0.05, w - 0.016, 0.003), (d - 0.044, w - 0.006, 0.006), (d - 0.042, w - 0.002, 0.012), (d - 0.046, w - 0.004, h * 0.6), (d - 0.056, w - 0.01, h - 0.012), (d - 0.062, w - 0.018, h - 0.002), (d - 0.075, w - 0.03, h)]
    m.grid([[Vector((p.x - 0.022, p.y, z)) for p in outline(a, b, 0.028, z, corner=6)] for a, b, z in body], 'white', flat_caps=True)
    # 前框：外輪廓一路接到出風口
    face = move(0, 0, h / 2) @ UPRIGHT
    loop = lambda hh, ww, r, x, up=0.0: [face @ (p + Vector((up, 0, 0))) for p in outline(hh, ww, r, x, corner=6)]
    m.grid([loop(h - 0.012, w - 0.008, 0.02, 0.044), loop(h - 0.002, w, 0.022, 0.05), loop(h - 0.002, w, 0.022, 0.078), loop(h - 0.007, w - 0.005, 0.02, 0.084), loop(h - 0.016, w - 0.014, 0.016, 0.0865),
            loop(0.202, 0.152, 0.006, 0.0868, 0.033), loop(0.198, 0.148, 0.005, 0.085, 0.033), loop(0.198, 0.148, 0.005, 0.056, 0.033)], 'white', cap=False)
    m.block('inside', (0.004, 0.156, 0.206), (0.056, 0, h / 2 + 0.033), 0)
    for i in range(7):
        z = h / 2 + 0.033 + (i - 3) * 0.0275
        m.block('white', (0.026, 0.147, 0.0045), (0, 0, 0), 0.0015, 2, move(0.0735, 0, z) @ Matrix.Rotation(0.42, 4, 'Y'))
    for y in (-0.045, 0.0, 0.045):
        m.block('dark', (0.003, 0.004, 0.19), (0.062, y, h / 2 + 0.033), 0)
    slab(m, 'inside', (0.05, 0.009, 0.0012), move(0.0862, 0, 0.062) @ UPRIGHT, 0.0044, 0.0004)
    slab(m, 'blade', (0.022, 0.0045, 0.0016), move(0.0868, 0, 0.051) @ UPRIGHT, 0.0021, 0.0004)
    slab(m, 'plastic', (0.082, w - 0.036, 0.0045), move(-0.01, 0, h - 0.0015), 0.014, 0.0015)
    for i in range(5):
        slab(m, 'white', (0.024, 0.017, 0.007), move(0.002, (i - 2) * 0.028, h + 0.002) @ Matrix.Rotation(0.12, 4, 'Y'), 0.003, 0.0015)
    for i in range(3):
        lathe(m, 'mint' if i == 1 else 'dark', [(0.0024, 0), (0.0024, 0.0006)], move(0.0863, (i - 1) * 0.014, h - 0.026) @ ALONG_X, 12)
    for y in (-0.07, 0.07):
        for x in (-0.07, 0.05):
            lathe(m, 'dark', [(0.012, -0.002), (0.012, 0.004)], move(x * 0.9, y, 0.002), 16)
    sweep(m, 'plastic', [(-0.09, 0.05, 0.05), (-0.112, 0.056, 0.03), (-0.116, 0.068, 0.005), (-0.108, 0.09, 0.0035), (-0.1, 0.11, 0.0035)], [(0.006, 0.006)], n=8, e=1)
    return m.finish()


def headphones():
    """Lying on a desk: resting on both cups and the top of the band."""
    m = Model('headphones')
    r, up = 0.088, 0.036
    arc = lambda q, a, lift=0.0: Vector((-0.008 - (q + 0.018) * math.sin(a), q * math.cos(a), up - (up - 0.0135) * math.sin(a) ** 1.4 + lift))
    path = lambda q, a, b, n: [arc(q, a + (b - a) * i / n) for i in range(n + 1)]
    sweep(m, 'tint', path(r, 0.0, math.pi, 14), [(0.012, 0.0045), (0.021, 0.0045), (0.024, 0.005), (0.021, 0.0045), (0.012, 0.0045)], side=Z, e=0.6, n=12, steps=3)
    sweep(m, 'dark', path(r - 0.0062, math.pi * 0.27, math.pi * 0.73, 8), [(0.015, 0.006), (0.021, 0.01), (0.022, 0.011), (0.021, 0.01), (0.015, 0.006)], side=Z, e=0.8, n=12, steps=3)
    for s in (-1, 1):
        cup = move(0.012, s * 0.082, up) @ Matrix.Rotation(s * -0.08, 4, 'Z') @ (ALONG_Y if s < 0 else ALONG_Y @ Matrix.Rotation(math.pi, 4, 'X'))
        # local z points at the other ear
        shell = [(0.004, -0.0125), (0.02, -0.0125), (0.0215, -0.0118), (0.0225, -0.0125), (0.03, -0.0105), (0.0335, -0.006), (0.0345, 0.0), (0.0338, 0.0045)]
        lathe(m, 'tint', shell, cup, 40, cap=False)
        lathe(m, 'chrome', [(0.0205, -0.0123), (0.0218, -0.0128), (0.023, -0.0122)], cup, 40, cap=False)
        lathe(m, 'tint', [(0.004, -0.0125), (0.0005, -0.0125)], cup, 40, cap=False)
        lathe(m, 'dark', [(0.0325, 0.003), (0.0355, 0.006), (0.0362, 0.0105), (0.0335, 0.0152), (0.028, 0.0165), (0.0225, 0.014), (0.0205, 0.0095), (0.02, 0.006)], cup, 40, cap=False)
        lathe(m, 'inside', [(0.021, 0.0085), (0.0005, 0.0085)], cup, 40, cap=False)
        # 掛耳：從頭帶末端夾住耳罩
        sweep(m, 'tint', [arc(r, 0.0 if s > 0 else math.pi) + Vector((-0.002, 0, 0)), Vector((0.0, s * 0.095, up)), Vector((0.013, s * 0.0945, up))], [(0.014, 0.004), (0.017, 0.0045), (0.012, 0.004)], side=Z, e=0.6, n=10, steps=4)
    sweep(m, 'dark', [(0.03, 0.09, 0.012), (0.05, 0.1, 0.004), (0.075, 0.075, 0.002), (0.085, 0.02, 0.002), (0.07, -0.03, 0.002), (0.055, 0.0, 0.0022), (0.07, 0.05, 0.004), (0.1, 0.06, 0.002)], [(0.003, 0.003)], n=6, e=1, steps=6)
    return m.finish()


def jug():
    """Wide insulated mug with a screw lid, a loop handle and a sticker."""
    m = Model('jug')
    lathe(m, 'tint', [(0.041, 0), (0.045, 0.002), (0.047, 0.006), (0.0475, 0.02), (0.0475, 0.136), (0.046, 0.142), (0.044, 0.144)], n=48, flat=True)
    lathe(m, 'chrome', [(0.0442, 0.143), (0.0442, 0.1465)], n=48, cap=False)
    lathe(m, 'plastic', [(0.0445, 0.146), (0.0478, 0.147), (0.0485, 0.149), (0.0485, 0.164), (0.0465, 0.168), (0.03, 0.17), (0.028, 0.168), (0.012, 0.168)], n=48, flat=True)
    for i in range(24):
        a = 2 * math.pi * i / 24
        m.block('plastic', (0.002, 0.004, 0.011), (0.0487 * math.cos(a), 0.0487 * math.sin(a), 0.1565), 0.0007, 1, turn=a)
    sweep(m, 'plastic', [(-0.045, 0, 0.128), (-0.075, 0, 0.126), (-0.088, 0, 0.09), (-0.078, 0, 0.05), (-0.045, 0, 0.044)], [(0.018, 0.009), (0.02, 0.009), (0.02, 0.009), (0.02, 0.009), (0.018, 0.009)], n=12, steps=5)
    # 貼紙沿杯身彎曲
    m.grid([[Vector((0.0479 * math.cos(a), 0.0479 * math.sin(a), z)) for a in [-0.5 + i / 10 for i in range(11)]] for z in (0.06, 0.105)], 'pic', close_u=False)
    return m.finish()


# ---------------- 包裝 ----------------
def tissue_pack():
    """Soft pack of tissues with the next sheet standing out of the slot."""
    m = Model('tissuePack')
    long, wide, high = 0.2, 0.105, 0.062
    rings = []
    for i in range(41):
        t = -1 + i / 20
        full = (1 - abs(t) ** 7) ** 0.45 if abs(t) < 1 else 0
        rings.append((t * long / 2, wide * (0.86 + 0.14 * full), high * full + 0.003))
    fin = 0.017
    first, last = rings[0], rings[-1]
    rings = [(first[0] - fin, wide * 0.84, 0.0018), (first[0] - fin / 2, wide * 0.85, 0.0018), *rings, (last[0] + fin / 2, wide * 0.85, 0.0018), (last[0] + fin, wide * 0.84, 0.0018)]
    m.mark = 2
    m.grid([section(Vector((0, y, 0.0015 + hh / 2)), X, Z, ww, hh, 0.5, 56) for y, ww, hh in rings], 'tint')
    m.mark = 0

    def crumple(p):
        side = abs(p.y) / (long / 2)
        pleats = 0.0022 * math.sin(p.x * 260 + 2 * noise.noise(p * 20)) * max(0, side - 0.72) * 3.5 if side < 1.0 else 0.0008 * math.sin(p.x * 300)
        return pleats + 0.0022 * noise.noise(p * 26) * min(1, p.z / 0.02)
    top = 0.0015 + high
    # 抽取口與露出的一張
    slot = [Vector((0.012 * math.cos(a), 0.052 * math.sin(a), 0)) for a in [2 * math.pi * i / 36 for i in range(36)]]
    m.grid([[p * k + Vector((0, 0, top + z)) for p in slot] for k, z in ((1.12, 0.0035), (1.0, 0.0045), (0.8, 0.0035))], 'white', cap=False)
    sheet = []
    for j in range(13):
        t = j / 12
        row = []
        for i in range(72):
            a = 2 * math.pi * i / 72
            fold = 1 + 0.42 * t * math.sin(5 * a + 1.3 * t) + 0.16 * t * math.sin(11 * a - 2 * t)
            q = Vector(((0.006 + 0.03 * t ** 1.5) * math.cos(a), (0.036 + 0.012 * t) * math.sin(a), 0)) * fold
            z = top - 0.006 + 0.062 * t + 0.012 * t * math.sin(2 * a + 0.8) + 0.005 * t * math.sin(7 * a)
            row.append(Vector((q.x + 0.012 * t * t, q.y, z)))
        sheet.append(row)
    m.mark = 2
    m.grid(sheet, 'white', cap=False)
    m.mark = 0
    obj = m.finish()
    skin = {v for p in obj.data.polygons if obj['slots'][p.material_index] == 'tint' for v in p.vertices}
    before = {i: obj.data.vertices[i].co.copy() for i in range(len(obj.data.vertices)) if i not in skin}
    displaced(obj, crumple)
    for i, co in before.items():
        obj.data.vertices[i].co = co
    obj.data.update()
    return obj


def paper_bag(name, print_=None):
    """Gusseted paper bag with a folded rim and cord handles. print_: 'marks' (white on the colour) or 'stripes' (colour on white)."""
    m = Model(name)
    w, d, h = 0.25, 0.1, 0.3
    paper = 'white' if print_ == 'stripes' else 'tint'
    front = lambda z: d / 2 - 0.012 * (z / h) ** 1.5
    half = lambda z: w / 2 - 0.002 * z / h

    def ring(z, inset=0.0):
        x, y = front(z) - inset, half(z) - inset
        fold = 0.03 * (z / h) ** 1.2
        side = lambda s, order: [Vector((x * q, s * (y - fold * (1 - abs(q))), z)) for q in order]
        flat = [-1 + i / 6 for i in range(1, 12)]
        flat = [q for q in flat if abs(q) < 0.98]
        return [Vector((x, -y, z)), *[Vector((x, y * q, z)) for q in flat], *side(1, (1, 0.5, 0, -0.5)), Vector((-x, y, z)),
                *[Vector((-x, -y * q, z)) for q in flat], *side(-1, (-1, -0.5, 0, 0.5))]
    heights = [0, 0.003, 0.04, 0.08, 0.083, 0.13, 0.18, 0.225, 0.262]
    m.grid([ring(z) for z in heights], paper, cap='start', smooth=False, flat_caps=True)
    m.grid([ring(0.262, -0.0007), ring(h, -0.0007), ring(h, 0.0008), ring(0.19, 0.0012), ring(0.1, 0.0015)], paper, cap=False, smooth=False)  # 上緣反折
    x, y = front(0.1) - 0.0015, half(0.1) - 0.012
    patch(m, [Vector((s * x, t * y, 0.1)) for s, t in ((1, 1), (-1, 1), (-1, -1), (1, -1))], 'inside')
    for s in (-1, 1):
        x = s * (front(0.27) - 0.004)
        sweep(m, 'white', [(x, -0.045, 0.255), (x, -0.045, 0.3), (x * 1.05, -0.034, 0.36), (x * 1.1, 0, 0.385), (x * 1.05, 0.034, 0.36), (x, 0.045, 0.3), (x, 0.045, 0.255)], [(0.0052, 0.0052)], side=X, e=1, n=8, steps=5)
        m.block(paper, (0.0012, 0.12, 0.035), (s * (front(0.27) - 0.0022), 0, 0.262), 0)
    if print_:
        light_source(m, (front(0.155) + 0.004, 0.0103, 0.155))  # just outside, or the lining of the bag is nearer
        m.mark = 1
        for s in (-1, 1):
            at = lambda u, z: Vector((s * (front(z) + 0.0007), s * u, z))
            draw = lambda points: patch(m, [at(u, z) for u, z in points], 'white' if print_ == 'marks' else 'tint')
            if print_ == 'marks':
                for j in range(5):
                    for i in range(9):
                        u, z = (i - 4) * 0.025, 0.105 + j * 0.032
                        draw([(u - 0.0035, z), (u + 0.0035, z), (u + 0.0045, z + 0.015), (u - 0.0045, z + 0.015)])
                        draw([(u - 0.003, z - 0.008), (u + 0.003, z - 0.008), (u + 0.003, z - 0.003), (u - 0.003, z - 0.003)])
            else:
                for i in range(11):  # 斜紋在左半面，右半面是散落的小點
                    z0 = 0.012 + i * 0.0235
                    u0, u1, rise = -w / 2 + 0.004, -0.028, 0.05
                    top = min(0.256, z0 + rise)
                    if z0 + 0.012 < 0.256:
                        cut = u0 + (u1 - u0) * (top - z0) / rise
                        draw([(u0, z0), (cut, top), (cut, min(0.258, top + 0.012)), (u0, z0 + 0.012)])
                for i in range(34):
                    u, z = 0.0 + (i * 0.0371) % 0.112, 0.016 + (i * 0.0683) % 0.235
                    a, q = i * 1.7, 0.004 + (i % 3) * 0.0016
                    draw([(u + q * math.cos(a + k * math.pi / 3), z + q * math.sin(a + k * math.pi / 3)) for k in range(6)])
        m.mark = 0
    return m.finish()


def can():
    """330 ml drinks can."""
    m = Model('can')
    lathe(m, 'chrome', [(0.0245, 0.0025), (0.0255, 0), (0.027, 0.0012), (0.0315, 0.0075)], n=36)
    lathe(m, 'tint', [(0.0315, 0.0075), (0.033, 0.011), (0.0331, 0.05), (0.033, 0.1), (0.031, 0.106)], n=36, cap=False)
    lathe(m, 'chrome', [(0.031, 0.106), (0.0275, 0.1115), (0.0278, 0.1145), (0.0268, 0.1152), (0.0258, 0.1145), (0.025, 0.111), (0.0235, 0.1105)], n=36, flat=True)
    slab(m, 'chrome', (0.022, 0.013, 0.0012), move(0.003, 0, 0.1112), 0.006, 0.0004)
    slab(m, 'inside', (0.008, 0.006, 0.0002), move(0.0085, 0, 0.1124), 0.0028, 0.0001)
    lathe(m, 'chrome', [(0.0022, 0), (0.0018, 0.001)], move(0, 0, 0.1124), 12)
    return m.finish()


def food_tin():
    """Tin with a paper label between two rolled rims."""
    m = Model('foodTin')
    r, h = 0.037, 0.105
    lathe(m, 'chrome', [(r - 0.003, 0.002), (r - 0.001, 0), (r + 0.001, 0.0012), (r + 0.001, 0.0035), (r - 0.0008, 0.0055), (r - 0.0008, h - 0.0055), (r + 0.001, h - 0.0035), (r + 0.001, h - 0.0012), (r - 0.001, h),
                        (r - 0.003, h - 0.001), (r - 0.0035, h - 0.004), (r - 0.012, h - 0.004), (r - 0.013, h - 0.0034), (r - 0.014, h - 0.004)], n=40, flat=True)
    lathe(m, 'tint', [(r, 0.009), (r, h - 0.009)], n=40, cap=False)
    m.grid([[Vector(((r + 0.0004) * math.cos(a), (r + 0.0004) * math.sin(a), z)) for a in [-0.9 + 0.15 * i for i in range(13)]] for z in (0.034, 0.066)], 'inside', close_u=False)
    return m.finish()


# ---------------- 布與皮 ----------------
def neck_pillow():
    m = Model('neckPillow')
    rings, spine = [], []
    count = 56
    for i in range(count + 1):
        t = -1 + 2 * i / count
        a = math.pi + t * 2.45  # the opening faces the front
        end = max(0.02, 1 - abs(t) ** 9) ** 0.5
        thick = (0.09 + 0.012 * math.cos(math.pi * t) ** 2) * end
        out = Vector((math.cos(a), math.sin(a), 0))
        c = Vector((0.0, 0.0, 0.05)) + Vector((out.x * 0.105, out.y * 0.098, 0))
        rings.append(section(c, out, Z, thick * 1.02, thick * 1.0, 0.92, 28))
        spine.append(c + out * thick * 0.512)
    m.grid(rings, 'tint')
    sweep(m, 'tint', spine[2:-2:4], [(0.004, 0.004)], side=Z, e=1, n=6, steps=4)
    m.block('white', (0.0012, 0.02, 0.012), (-0.1575, 0.02, 0.045), 0)
    obj = m.finish()
    displaced(obj, lambda p: 0.0035 * noise.noise(p * 17) + 0.0012 * noise.noise(p * 45))
    return obj


def wedge_cushion():
    """Wedge-shaped foam seat cushion with a carrying strap."""
    m = Model('wedgeCushion')
    w, d = 0.4, 0.4
    thick = lambda x: 0.082 - 0.09 * x
    place = lambda p: Vector((p.x, p.y, (p.z / 0.1 + 0.5) * thick(p.x)))
    pillow(m, 'tint', (d, w, 0.1), 0.16, 0.2, 96, 20, place)
    top = lambda x: thick(x) + 0.0015
    path = [(-0.09, -0.2015, 0.04), (-0.089, -0.2015, top(-0.088) - 0.016), (-0.088, -0.196, top(-0.088) + 0.0005)] + [(-0.085 + 0.02 * math.sin(i * 0.9), -0.17 + i * 0.0425, top(-0.085) + 0.004 + 0.006 * math.sin(math.pi * i / 8)) for i in range(9)] + [(-0.088, 0.196, top(-0.088) + 0.0005), (-0.089, 0.2015, top(-0.088) - 0.016), (-0.09, 0.2015, 0.04)]
    sweep(m, 'dark', path, [(0.026, 0.0025)], side=X, e=0.4, n=8, steps=3)
    m.block('chrome', (0.034, 0.02, 0.006), (-0.084, 0.05, top(-0.085) + 0.0085), 0.002)
    m.block('white', (0.022, 0.034, 0.0012), (0.15, -0.15, top(0.15)), 0, matrix=Matrix())
    obj = m.finish()
    skin = {v for p in obj.data.polygons if obj['slots'][p.material_index] == 'tint' for v in p.vertices}
    for i in skin:
        v = obj.data.vertices[i]
        v.co.z += 0.0022 * noise.noise(v.co * 13) * min(1, v.co.z / 0.03)
    obj.data.update()
    return obj


def briefcase():
    m = Model('briefcase')
    w, d, h = 0.4, 0.085, 0.29
    body = Matrix.Translation((0, 0, h / 2)) @ UPRIGHT
    pillow(m, 'leather', (h, w, d), 0.16, 0.3, 80, 22, lambda p: Vector((p.x, p.y, p.z * (1 - 0.35 * max(0, p.x / h + 0.1)))), body)
    for x in (d * 0.36, -d * 0.36):  # 前後片的滾邊
        ring = [body @ Vector((p.x, p.y, x * (1 - 0.35 * max(0, p.x / h + 0.1)))) for p in outline(h - 0.014, w - 0.014, 0.05, 0, corner=6)]
        sweep(m, 'leather', ring, [(0.0045, 0.0045)], side=X, e=1, n=6, steps=2, closed=True)
    sweep(m, 'leather', [(-0.026, 0, h - 0.02), (-0.018, 0, h + 0.004), (0.012, 0, h + 0.001), (0.04, 0, h - 0.04), (0.046, 0, h - 0.13)], [(w - 0.03, 0.004), (w - 0.026, 0.004), (w - 0.026, 0.004), (w - 0.03, 0.004), (w - 0.06, 0.003)], e=0.15, n=24, steps=5)
    m.block('chrome', (0.004, 0.03, 0.036), (0.0485, 0, h - 0.125), 0.0015)
    m.block('inside', (0.001, 0.004, 0.01), (0.0508, 0, h - 0.13), 0)
    for s in (-1, 1):
        lathe(m, 'chrome', [(0.009, -0.002), (0.009, 0.002)], move(-0.004, s * 0.055, h + 0.008) @ ALONG_Y, 18)
    sweep(m, 'leather', [(-0.004, -0.057, h + 0.006), (-0.006, -0.05, h + 0.034), (-0.006, 0, h + 0.044), (-0.006, 0.05, h + 0.034), (-0.004, 0.057, h + 0.006)], [(0.014, 0.01), (0.016, 0.013), (0.018, 0.015), (0.016, 0.013), (0.014, 0.01)], side=X, n=12, steps=5)
    return m.finish()


def laptop_stand():
    """Folding plastic stand: two cut-out plates hinged at the front, held open by struts."""
    m = Model('laptopStand')
    long, wide, t = 0.25, 0.27, 0.011

    def plate(matrix, detail):
        bar = lambda a, b, size: m.block('plastic', ((Vector(b) - Vector(a)).length + size * 0.7, size, t), (0, 0, 0), 0.003, 2,
                                         matrix @ move((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0) @ Matrix.Rotation(math.atan2(b[1] - a[1], b[0] - a[0]), 4, 'Z'))
        a, b = long / 2 - 0.011, wide / 2 - 0.011
        corner = 0.045
        points = [(a, -b + corner), (a, b - corner), (a - corner * 0.6, b), (-a + corner * 0.6, b), (-a, b - corner), (-a, -b + corner), (-a + corner * 0.6, -b), (a - corner * 0.6, -b)]
        for i, p in enumerate(points):
            bar(p, points[(i + 1) % 8], 0.022)
        if not detail:
            return
        for s in (-1, 1):
            for q in (-1, 1):
                bar((q * (a - 0.018), s * (b - 0.03)), (q * 0.034, s * 0.03), 0.02)
            bar((0.0, s * 0.03), (0.0, s * b), 0.014)
        slab(m, 'plastic', (0.092, 0.084, t + 0.001), matrix @ move(0, 0, -t / 2), 0.016, 0.003)
        slab(m, 'dark', (0.05, 0.05, 0.0012), matrix @ move(0, 0, t / 2 + 0.0004), 0.01, 0.0004)
        for s in (-1, 1):  # 止滑墊與前緣擋片
            m.block('dark', (0.05, 0.014, 0.002), (-0.05, s * b, t / 2 + 0.0005), 0.0008, 1, matrix)
            m.block('plastic', (0.012, 0.04, 0.026), (a + 0.004, s * 0.06, t / 2 + 0.008), 0.003, 2, matrix)
    plate(move(0, 0, t / 2 + 0.002), False)
    tilt = 0.3
    top = move(long / 2 - 0.011, 0, 0.02) @ Matrix.Rotation(tilt, 4, 'Y') @ move(-(long / 2 - 0.011), 0, 0)
    plate(top, True)
    for s in (-1, 1):
        lathe(m, 'dark', [(0.0065, -0.02), (0.0065, 0.02)], move(long / 2 - 0.011, s * 0.075, 0.0135) @ ALONG_Y, 16)
        high = top @ Vector((-0.085, s * 0.09, -t / 2))
        sweep(m, 'plastic', [Vector((-0.1, s * 0.09, 0.012)), (Vector((-0.1, s * 0.09, 0.012)) + high) / 2, high], [(0.018, 0.007)], n=8, steps=2)
    return m.finish()


def build_all():
    items = [
        purifier(), air_cooler(), headphones(), jug(), tissue_pack(), paper_bag('paperBag'), paper_bag('paperBagMarks', 'marks'), paper_bag('paperBagStripes', 'stripes'),
        can(), food_tin(), neck_pillow(), wedge_cushion(), briefcase(), laptop_stand(),
    ]
    return {o.name: o for o in items}
