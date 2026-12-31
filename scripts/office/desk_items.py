"""Hard objects on and around the desks: computers, cups, fans, umbrellas and the snack bag on the PC.

Same frame as models.py: front = +X, up = +Z, metres, standing on z = 0. Sizes follow the video.
"""
import math

from mathutils import Matrix, Vector, noise

from models import Model, displaced, crease, pillow, section, sweep

Z = Vector((0, 0, 1))
ALONG_X = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (-1, 0, 0, 0), (0, 0, 0, 1)))  # turns a lathe's axis from z to x
ALONG_Y = Matrix(((1, 0, 0, 0), (0, 0, 1, 0), (0, -1, 0, 0), (0, 0, 0, 1)))


def move(x, y, z):
    return Matrix.Translation((x, y, z))


def lathe(m, material, profile, matrix=Matrix(), n=32, squash=1.0, cap=True, flat=False):
    """profile = [(radius, height)] around the local z axis; squash stretches it along y."""
    ring = [(math.cos(2 * math.pi * i / n), math.sin(2 * math.pi * i / n) * squash) for i in range(n)]
    m.grid([[matrix @ Vector((r * c, r * s, z)) for c, s in ring] for r, z in profile], material, cap=cap, flat_caps=flat)


def outline(w, d, r, z, inset=0.0, corner=5):
    """Rounded rectangle in XY at height z."""
    a, b, r = w / 2 - inset, d / 2 - inset, max(0.0004, r - inset)
    out = []
    for k, (sx, sy) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1))):
        for i in range(corner + 1):
            t = math.pi / 2 * (k + i / corner)
            out.append(Vector((sx * (a - r) + r * math.cos(t), sy * (b - r) + r * math.sin(t), z)))
    return out


def slab(m, material, size, matrix=Matrix(), corner=0.01, edge=0.002):
    """Flat plate lying in XY from z = 0 up, rounded corners and softened edges."""
    w, d, h = size
    e = min(edge, h * 0.45)
    levels = [(0, e), (e * 0.3, e * 0.3), (e, 0), (h - e, 0), (h - e * 0.3, e * 0.3), (h, e)]
    m.grid([[matrix @ p for p in outline(w, d, corner, z, i)] for z, i in levels], material, flat_caps=True)


# ---------------- 電腦 ----------------
def monitor():
    """24-inch monitor; the picture itself is a separate plane added by props.js."""
    m = Model('monitor')
    w, h, y = 0.61, 0.345, 0.2925
    upright = Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))  # plate's x → up, thickness → front
    slab(m, 'tint', (h + 0.024, w + 0.012, 0.013), move(-0.007, 0, y - 0.005) @ upright, 0.006, 0.0025)
    m.block('chrome', (0.001, 0.034, 0.0045), (0.0065, 0, y - h / 2 - 0.009), 0)
    # 背殼：越往後越小
    rings = []
    for x, sy, sz in ((-0.006, 0.585, 0.325), (-0.014, 0.58, 0.32), (-0.026, 0.5, 0.262), (-0.036, 0.4, 0.2), (-0.041, 0.37, 0.182), (-0.042, 0.35, 0.166)):
        rings.append(section(Vector((x, 0, y - 0.004)), Vector((0, 1, 0)), Z, sy, sz, 0.28, 48))
    m.grid(rings, 'tint', flat_caps=True)
    for i in range(17):  # 散熱孔
        m.block('inside', (0.003, 0.009, 0.004), (0, (i - 8) * 0.0165, 0), 0, matrix=move(-0.0378, 0, y + 0.0915) @ Matrix.Rotation(0.507, 4, 'Y'))
    m.block('inside', (0.003, 0.2, 0.008), (0, 0, 0), 0.001, matrix=move(-0.0378, 0, y - 0.0995) @ Matrix.Rotation(-0.507, 4, 'Y'))
    m.block('dark', (0.004, 0.055, 0.016), (-0.0425, 0, y + 0.052), 0.0015)
    # 支架
    slab(m, 'plastic', (0.098, 0.098, 0.014), move(-0.052, 0, y - 0.004) @ upright, 0.012, 0.003)
    sweep(m, 'tint', [(-0.056, 0, y + 0.012), (-0.063, 0, y - 0.06), (-0.06, 0, 0.12), (-0.048, 0, 0.05), (-0.034, 0, 0.012)],
          [(0.056, 0.018), (0.058, 0.02), (0.062, 0.018), (0.072, 0.016), (0.09, 0.014)], e=0.35, n=20, steps=6)
    ring = [Vector((-0.0695, 0.012 * math.cos(a), 0.105 + 0.012 * math.sin(a))) for a in [2 * math.pi * i / 12 for i in range(12)]]
    sweep(m, 'dark', ring, [(0.005, 0.004)], side=Vector((1, 0, 0)), n=6, steps=2, closed=True)
    lathe(m, 'tint', [(0.092, 0.0), (0.099, 0.0012), (0.1, 0.004), (0.098, 0.0075), (0.088, 0.0102), (0.05, 0.0128), (0.02, 0.0136)], move(-0.012, 0, 0), 56, 1.22, flat=True)
    return m.finish()


def keys(m, material, rows, top, unit, height, matrix=Matrix()):
    """Rows of tapered key caps. rows = [(x, [(y in units, width in units)])], y grows to the typist's right (-y)."""
    for x, row in rows:
        for y, width in row:
            cx, cy = x, -(y + width / 2) * unit
            hx, hy = unit * 0.45, (width - 0.1) * unit / 2
            low = [Vector((cx + sx * hx, cy + sy * hy, top)) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
            t = min(0.0022, height * 0.5)
            high = [Vector((cx + sx * (hx - t), cy + sy * (hy - t), top + height)) for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1))]
            m.mark = 1  # too narrow for their own light: they take the shade between the keys
            verts = m.grid([[matrix @ p for p in low], [matrix @ p for p in high]], material, cap=False, smooth=False)
            m.mark = 0
            m.face(verts[1], material)


def spread(widths, start=0.0):
    out = []
    for w in widths:
        if w > 0:
            out.append((start, w))
        start += abs(w)
    return out


def keyboard():
    m = Model('keyboard')
    u = 0.0188
    tilt = move(0, 0, 0.002) @ Matrix.Rotation(math.radians(3.2), 4, 'Y')
    slab(m, 'tint', (0.14, 0.436, 0.017), tilt @ move(0, 0, 0.003), 0.007, 0.0035)
    m.mark = -1
    m.block('tint', (0.004, 0.4, 0.0006), (0.0432, 0, 0.0203), 0, matrix=tilt)
    m.mark = 0
    # 104 鍵：功能列、主鍵區、方向鍵區、數字鍵區
    main = [spread([1, -1, 1, 1, 1, 1, -0.5, 1, 1, 1, 1, -0.5, 1, 1, 1, 1]), spread([1] * 13 + [2]), spread([1.5] + [1] * 12 + [1.5]),
            spread([1.75] + [1] * 11 + [2.25]), spread([2.25] + [1] * 10 + [2.75]), spread([1.25] * 3 + [6.25] + [1.25] * 4)]
    nav = [[1, 1, 1], [1, 1, 1], [1, 1, 1], [], [-1, 1], [1, 1, 1]]
    pad = [[1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1], [1, 1, 1, 1], [2, 1]]
    rows = []
    for i in range(6):
        x = -0.054 + (i * 1.0 + (0.28 if i else 0)) * u
        rows.append((x, main[i] + spread(nav[i], 15.25) + spread(pad[i], 18.5)))
    keys(m, 'tint', rows, 0.0195, u, 0.0068, tilt @ move(0, 11.25 * u, 0))
    for y in (-0.17, 0.17):
        m.block('dark', (0.012, 0.03, 0.008), (-0.055, y, 0.005), 0.001)
    for i in range(3):
        m.block('chrome', (0.0022, 0.0035, 0.0008), (-0.062, -0.165 - i * 0.012, 0.0203), 0, matrix=tilt)
    return m.finish()


def laptop():
    m = Model('laptop')
    slab(m, 'tint', (0.226, 0.322, 0.0135), move(0, 0, 0.003), 0.012, 0.004)
    top = 0.0165
    m.mark = -1
    m.block('plastic', (0.112, 0.286, 0.0005), (-0.032, 0, top), 0)
    m.mark = 0
    u = 0.0188
    rows = [(-0.0785, spread([1] * 15)), (-0.0615, spread([1] * 13 + [2])), (-0.0428, spread([1.5] + [1] * 12 + [1.5])), (-0.024, spread([1.8] + [1] * 11 + [2.2])),
            (-0.0052, spread([2.3] + [1] * 10 + [2.7])), (0.0136, spread([1, 1, 1, 1.2, 5.6, 1.2, 1, 1, 1, 1]))]
    keys(m, 'dark', rows, top + 0.0004, u, 0.0014, move(0, 7.5 * u, 0))
    m.block('inside', (0.0715, 0.1215, 0.0003), (0.0675, 0.006, top), 0)  # 觸控板的細縫
    slab(m, 'tint', (0.07, 0.12, 0.0007), move(0.0675, 0.006, top), 0.004, 0.0003)
    m.block('pic', (0.017, 0.017, 0.0003), (0.09, -0.135, top), 0)
    for s in (-1, 1):  # 側邊連接埠
        for x, w in ((-0.075, 0.014), (-0.05, 0.009), (-0.03, 0.009)):
            m.block('inside', (w, 0.0012, 0.004), (x, s * 0.161, 0.0095), 0)
        m.block('dark', (0.012, 0.09, 0.003), (0.09 * s, 0, 0.0015), 0.001)
    lathe(m, 'dark', [(0.0058, -0.125), (0.0058, 0.125)], move(-0.1125, 0, 0.0155) @ ALONG_Y, 14)
    # 上蓋：往後仰，螢幕畫面由 props.js 貼上
    tilt = 0.3
    lid = Matrix.Translation((-0.112 - math.sin(tilt) * 0.107, 0, 0.018 + math.cos(tilt) * 0.107)) @ Matrix.Rotation(-tilt, 4, 'Y') @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1)))
    slab(m, 'tint', (0.214, 0.322, 0.0055), lid @ move(0, 0, -0.0035), 0.011, 0.002)
    slab(m, 'plastic', (0.208, 0.316, 0.0008), lid @ move(0, 0, 0.0021), 0.009, 0.0003)
    lathe(m, 'chrome', [(0.013, -0.0002), (0.013, 0.0004)], lid @ move(0.005, 0, -0.0039), 24)
    lathe(m, 'chrome', [(0.0016, 0), (0.0016, 0.0003)], lid @ move(0.1025, 0, 0.0029), 10)
    return m.finish()


def mouse():
    m = Model('mouse')

    def shape(p):
        t = p.x / 0.054
        arch = 1 + 0.16 * math.cos((t + 0.25) * 1.5)
        return Vector((p.x, p.y * (1 - 0.1 * math.exp(-(t / 0.45) ** 2)), 0.007 + (p.z * arch if p.z > 0 else p.z * 0.24)))
    pillow(m, 'tint', (0.108, 0.064, 0.05), 0.72, 0.75, 48, 26, shape)
    over = lambda x, y=0: shape(Vector((x, y, 0.025 * max(0.0, 1 - abs(x / 0.054) ** 2.7) ** 0.375))).z
    sweep(m, 'inside', [(x, 0, over(x) - 0.0005) for x in (-0.004, 0.012, 0.028, 0.042, 0.05)], [(0.0016, 0.0022)], n=6, steps=3)
    lathe(m, 'dark', [(0.007, -0.0035), (0.0088, -0.0025), (0.0088, 0.0025), (0.007, 0.0035)], move(0.026, 0, over(0.026) - 0.0042) @ ALONG_Y, 20)
    return m.finish()


def tower():
    """Desktop PC. The back (-X) shows a power supply, a fan and slots, as seen over the partition in the video."""
    m = Model('tower')
    m.block('plastic', (0.39, 0.178, 0.385), (-0.002, 0, 0.2055), 0.004)
    for s in (-1, 1):
        m.block('plastic', (0.36, 0.003, 0.36), (-0.012, s * 0.0895, 0.206), 0.0012)
        for x in (-0.15, 0.15):
            m.block('dark', (0.04, 0.025, 0.016), (x, s * 0.066, 0.008), 0.003)
    # 前面板
    slab(m, 'plastic', (0.392, 0.18, 0.014), move(0.19, 0, 0.206) @ Matrix(((0, 0, 1, 0), (0, 1, 0, 0), (1, 0, 0, 0), (0, 0, 0, 1))), 0.008, 0.004)
    m.block('dark', (0.002, 0.15, 0.04), (0.2045, 0, 0.36), 0.0008)
    m.block('chrome', (0.0012, 0.02, 0.003), (0.2057, 0.05, 0.349), 0)
    for i in range(20):
        m.block('inside', (0.0015, 0.13, 0.0045), (0.2042, 0, 0.04 + i * 0.0098), 0)
    lathe(m, 'chrome', [(0.0095, 0), (0.0095, 0.0014), (0.008, 0.002)], move(0.2038, -0.055, 0.292) @ ALONG_X, 24)
    for i in range(2):
        m.block('inside', (0.0015, 0.013, 0.0055), (0.2042, 0.01 + i * 0.022, 0.292), 0)
        lathe(m, 'inside', [(0.0032, 0), (0.0032, 0.0006)], move(0.2039, 0.058 + i * 0.012, 0.292) @ ALONG_X, 12)
    # 背面
    back = -0.1975
    m.block('chrome', (0.002, 0.164, 0.372), (back, 0, 0.206), 0)

    def grille(y, z, r):
        lathe(m, 'inside', [(r, -0.0006), (r, 0.0006)], move(back - 0.001, y, z) @ ALONG_X, 40)
        for k in range(1, 7):
            q = r * k / 6
            ring = [Vector((back - 0.0035, y + q * math.cos(a), z + q * math.sin(a))) for a in [2 * math.pi * i / 16 for i in range(16)]]
            sweep(m, 'chrome', ring, [(0.0016, 0.0016)], side=Vector((1, 0, 0)), n=4, steps=2, closed=True)
        for a in (math.pi / 4, 3 * math.pi / 4):
            d = Vector((0, math.cos(a), math.sin(a))) * r * 1.08
            c = Vector((back - 0.0028, y, z))
            sweep(m, 'chrome', [c - d, c, c + d], [(0.0022, 0.0016)], side=Vector((1, 0, 0)), n=4, steps=1)
        lathe(m, 'dark', [(r * 0.3, 0), (r * 0.3, 0.001)], move(back - 0.0024, y, z) @ ALONG_X, 20)
    grille(-0.03, 0.262, 0.044)
    m.block('dark', (0.003, 0.15, 0.085), (back - 0.0005, 0, 0.345), 0.0008)
    grille(-0.02, 0.345, 0.036)
    m.block('inside', (0.002, 0.026, 0.02), (back - 0.002, 0.05, 0.352), 0.0008)
    m.block('inside', (0.0015, 0.042, 0.125), (back - 0.001, 0.052, 0.235), 0)
    for i, (w, h, c) in enumerate(((0.014, 0.013, 'chrome'), (0.014, 0.006, 'dark'), (0.03, 0.012, 'pic'), (0.026, 0.008, 'chrome'), (0.014, 0.013, 'chrome'), (0.03, 0.01, 'dark'))):
        m.block(c, (0.004, w, h), (back - 0.002, 0.052, 0.285 - i * 0.02), 0)
    for i in range(6):
        m.block('chrome', (0.003, 0.1, 0.012), (back - 0.0015, 0.02, 0.15 - i * 0.02), 0.0008)
        m.block('inside', (0.0032, 0.08, 0.0025), (back - 0.0016, 0.02, 0.15 - i * 0.02), 0)
    return m.finish()


# ---------------- 杯壺 ----------------
def tumbler(name, lidded=True):
    """Tapered steel tumbler, 20 cm."""
    m = Model(name)
    lathe(m, 'dark', [(0.0245, 0), (0.0272, 0.0008), (0.0282, 0.004)], n=48)
    lathe(m, 'tint', [(0.0275, 0.0035), (0.0288, 0.0045), (0.0295, 0.008), (0.0372, 0.176), (0.0374, 0.18), (0.0368, 0.1815)], n=48, cap=True if lidded else 'start')
    if lidded:
        lathe(m, 'chrome', [(0.0355, 0.18), (0.0368, 0.1808), (0.0368, 0.1838), (0.0355, 0.1845)], n=48)
        lathe(m, 'plastic', [(0.0368, 0.184), (0.039, 0.1855), (0.0393, 0.189), (0.0387, 0.1985), (0.0375, 0.2), (0.0352, 0.2), (0.0342, 0.1985), (0.0335, 0.194), (0.031, 0.1932)], n=48, flat=True)
        slab(m, 'dark', (0.03, 0.017, 0.0036), move(0.008, 0, 0.1932), 0.006, 0.0012)
        lathe(m, 'inside', [(0.0045, 0), (0.0045, 0.0005)], move(-0.02, 0, 0.1932), 16)
    else:  # 杯蓋打開：不鏽鋼內壁與飲料
        lathe(m, 'chrome', [(0.0368, 0.1812), (0.0372, 0.186), (0.0372, 0.193), (0.0362, 0.1938), (0.035, 0.193), (0.0345, 0.185), (0.0325, 0.15)], n=48, cap=False)
        lathe(m, 'inside', [(0.0335, 0.158), (0.0335, 0.159)], n=40, flat=True)
    return m.finish()


def flask():
    """Insulated bottle, 26 cm: rubber boot, steel ring, straw lid with a carry loop."""
    m = Model('flask')
    lathe(m, 'dark', [(0.038, 0), (0.042, 0.0015), (0.0432, 0.005), (0.0432, 0.036), (0.0424, 0.0375)], n=48)
    lathe(m, 'tint', [(0.0405, 0.036), (0.0418, 0.037), (0.0418, 0.176), (0.0408, 0.189), (0.0375, 0.2), (0.0335, 0.206), (0.032, 0.2085)], n=48)
    lathe(m, 'chrome', [(0.0315, 0.207), (0.0328, 0.2085), (0.0328, 0.2125), (0.0315, 0.214)], n=48)
    lathe(m, 'plastic', [(0.0325, 0.2135), (0.0342, 0.215), (0.0342, 0.232), (0.033, 0.2365), (0.029, 0.2392), (0.02, 0.24)], n=48, flat=True)
    for i in range(24):  # 蓋緣止滑紋
        a = 2 * math.pi * i / 24
        m.block('plastic', (0.0014, 0.0034, 0.013), (0.0344 * math.cos(a), 0.0344 * math.sin(a), 0.2232), 0, matrix=Matrix(), turn=a)
    m.block('dark', (0.044, 0.018, 0.007), (0.002, 0, 0.2425), 0.002)
    sweep(m, 'dark', [(-0.012, 0, 0.244), (-0.013, 0, 0.255), (-0.008, 0, 0.266), (0.002, 0, 0.272)], [(0.015, 0.012), (0.014, 0.011), (0.013, 0.01), (0.012, 0.008)], n=14, steps=5)
    ring = [Vector((0, 0.052 + 0.021 * math.cos(a), 0.213 + 0.021 * math.sin(a))) for a in [2 * math.pi * i / 14 for i in range(14)]]
    sweep(m, 'dark', ring, [(0.007, 0.0045)], side=Vector((1, 0, 0)), n=8, steps=3, closed=True)
    return m.finish()


def cup():
    """Takeaway cup with a sip lid, 12 cm."""
    m = Model('cup')
    lathe(m, 'tint', [(0.0275, 0), (0.029, 0.0008), (0.0297, 0.004), (0.0395, 0.104), (0.0408, 0.1055), (0.0408, 0.108), (0.0395, 0.109)], n=48)
    lathe(m, 'tint', [(0.0322, 0.028), (0.0338, 0.029), (0.0385, 0.076), (0.0375, 0.0772)], n=48, cap=False)  # 杯套
    lathe(m, 'plastic', [(0.0408, 0.105), (0.0428, 0.106), (0.0428, 0.1105), (0.0405, 0.1125), (0.039, 0.1195), (0.0375, 0.1212), (0.0355, 0.1205), (0.0345, 0.1165), (0.031, 0.1155)], n=48, flat=True)
    slab(m, 'inside', (0.0035, 0.012, 0.0006), move(0.0262, 0, 0.1155), 0.0016, 0.0002)
    return m.finish()


def mug():
    m = Model('mug')
    lathe(m, 'tint', [(0.03, 0), (0.0315, 0.0012), (0.032, 0.004), (0.036, 0.0075), (0.0398, 0.014), (0.041, 0.024), (0.0415, 0.092), (0.0411, 0.0952), (0.0398, 0.0962), (0.0384, 0.0952),
                      (0.0378, 0.09), (0.0374, 0.03), (0.033, 0.0135)], n=48)
    lathe(m, 'coffee', [(0.0372, 0.0745), (0.0374, 0.0755)], n=40, flat=True)
    sweep(m, 'tint', [(0, 0.0395, 0.08), (0, 0.058, 0.0805), (0, 0.071, 0.068), (0, 0.0715, 0.046), (0, 0.06, 0.029), (0, 0.0395, 0.0235)],
          [(0.0125, 0.0075), (0.0115, 0.007), (0.011, 0.0068), (0.011, 0.0068), (0.0115, 0.007), (0.0125, 0.0075)], side=Vector((1, 0, 0)), e=0.8, n=14, steps=6)
    return m.finish()


# ---------------- 風扇 ----------------
def fan(name, blade):
    """Folding desk fan, 26 cm head: louvred rim, fine radial guard, five blades."""
    m = Model(name)
    r, c = 0.13, 0.17
    head = move(0, 0, c) @ ALONG_X
    for x in (-0.028, 0.028):
        s = math.copysign(1, x)
        lathe(m, 'tint', [(r - 0.006, x - s * 0.006), (r, x - s * 0.006), (r + 0.0015, x), (r, x + s * 0.005), (r - 0.004, x + s * 0.0065), (r - 0.0075, x + s * 0.004), (r - 0.006, x - s * 0.006)], head, 72, cap=False)
    m.mark = 1  # thin bars take their light from the hub
    for i in range(72):
        a = 2 * math.pi * i / 72
        m.block('tint', (0.0065, 0.0024, 0.05), (r - 0.0035, 0, 0), 0, matrix=head @ Matrix.Rotation(a, 4, 'Z'))
    for side, count in ((1, 60), (-1, 40)):
        for i in range(count):
            a0 = 2 * math.pi * i / count
            rings = []
            for k in range(5):
                q = 0.031 + (r - 0.036) * k / 4
                a = a0 + side * 0.16 * (k / 4) ** 1.5
                x = side * (0.031 + 0.0085 * math.sin(math.pi * (0.25 + 0.75 * k / 4)))
                d, t = Vector((math.cos(a), math.sin(a), 0)), Vector((-math.sin(a), math.cos(a), 0))
                p = d * q + Z * x
                rings.append([head @ (p + t * 0.0011), head @ (p + Z * side * 0.0012), head @ (p - t * 0.0011)])
            m.grid(rings, 'tint', cap=False)
    m.mark = 0
    lathe(m, 'tint', [(0.033, 0.0335), (0.035, 0.036), (0.035, 0.0395), (0.0325, 0.042), (0.03, 0.0428)], head, 40)
    m.bm.faces.ensure_lookup_table()
    m.bm.faces[-1][m.probe] = -1  # the lathe's end cap, facing front
    m.block('dark', (0.001, 0.018, 0.0035), (0.0432, 0, c), 0)
    lathe(m, 'tint', [(0.034, -0.034), (0.036, -0.042), (0.034, -0.058), (0.026, -0.066), (0.012, -0.068)], head, 40)
    for i in range(5):  # 扇葉
        a0 = 2 * math.pi * i / 5
        rings = []
        for k in range(9):
            q = 0.018 + (r - 0.028) * k / 8
            wide = 0.36 + 0.27 * math.sin(math.pi * min(1, 0.15 + 0.8 * k / 8))
            sweepback = 0.35 * (k / 8) ** 1.4
            front, rear = [], []
            for j in range(9):
                t = j / 8 - 0.5
                a = a0 - sweepback + t * 2 * wide
                x = 0.026 * t * (1 - 0.35 * k / 8) + 0.006 * (1 - 4 * t * t)
                p = Vector((q * math.cos(a), q * math.sin(a), x))
                front.append(head @ (p + Z * 0.0007))
                rear.append(head @ (p - Z * 0.0007))
            rings.append(front + rear[::-1])
        m.grid(rings, blade)
    lathe(m, blade, [(0.022, -0.016), (0.024, -0.012), (0.024, 0.014), (0.018, 0.02)], head, 28)
    lathe(m, 'dark', [(0.007, -0.036), (0.007, 0.035)], head, 14)
    # 支架與底座
    sweep(m, 'tint', [(-0.05, 0, c - 0.012), (-0.056, 0, c - 0.07), (-0.05, 0, 0.055), (-0.028, 0, 0.026), (0.002, 0, 0.018)],
          [(0.034, 0.02), (0.036, 0.018), (0.042, 0.018), (0.05, 0.016), (0.055, 0.012)], e=0.5, n=18, steps=6)
    lathe(m, 'tint', [(0.074, 0), (0.0785, 0.0015), (0.08, 0.006), (0.0795, 0.014), (0.076, 0.0195), (0.068, 0.0225), (0.05, 0.0235)], move(0.008, 0, 0), 56, 1.05, flat=True)
    lathe(m, 'dark', [(0.0082, 0), (0.0082, 0.001), (0.007, 0.0016)], move(0.062, 0, 0.0228), 20)
    return m.finish()


# ---------------- 雨傘 ----------------
def umbrella():
    """Folded umbrella hanging by its crook over a 1.12 m partition; +X points at the partition."""
    m = Model('umbrella')
    low, tie, hem = 0.34, 0.775, 0.93
    n, folds = 96, 8
    rings = []
    steps = 64
    for i in range(steps + 1):
        t = i / steps
        z = low + (hem - low) * t
        if z < tie:  # 綁帶以下：往傘尖收細
            q = (z - low) / (tie - low)
            radius = 0.0075 + 0.0285 * math.sin(q * math.pi * 0.62) ** 0.85 - 0.010 * max(0, q - 0.75) / 0.25
        else:  # 綁帶以上：傘裙鬆開再收回傘骨座
            q = (z - tie) / (hem - tie)
            radius = 0.0238 + 0.021 * math.sin(math.pi * min(1, q * 0.86)) ** 0.9 - 0.006 * q
        loose = 0.2 + 0.24 * max(0, (z - tie) / (hem - tie)) if z > tie else 0.12 + 0.1 * math.sin(math.pi * (z - low) / (tie - low))
        ring = []
        for j in range(n):
            a = 2 * math.pi * j / n
            wrap = folds * a + 7.5 * (z - tie) + 0.7 * math.sin(a * 2 + 1)  # 布折沿著傘身斜繞
            turn = (wrap / (2 * math.pi)) % 1
            saw = (turn / 0.76) ** 1.6 if turn < 0.76 else 0.5 + 0.5 * math.cos(math.pi * (turn - 0.76) / 0.24)
            wave = noise.noise(Vector((math.cos(a) * 1.4, math.sin(a) * 1.4, z * 14)))
            k = radius * (1 + loose * (saw - 0.45) + 0.16 * wave)
            drop = 0.012 * math.cos(folds * a) * max(0, (z - tie) / (hem - tie)) ** 3
            ring.append(Vector((k * math.cos(a), k * math.sin(a), z + drop)))
        rings.append(ring)
    m.mark = 2
    m.grid(rings, 'tint')
    m.mark = 0
    # 綁帶與扣子
    strap = [Vector((0.0262 * math.cos(a), 0.0262 * math.sin(a), tie + 0.004 * math.sin(a))) for a in [2 * math.pi * i / 16 for i in range(16)]]
    sweep(m, 'tint', strap, [(0.02, 0.0022)], side=Z, n=8, steps=3, closed=True)
    lathe(m, 'chrome', [(0.005, 0), (0.005, 0.0012), (0.0035, 0.002)], move(-0.0275, 0, tie) @ Matrix.Rotation(-math.pi / 2, 4, 'Y'), 16)
    # 傘骨尾珠、傘骨座、傘桿、傘尖
    for i in range(folds):
        a = 2 * math.pi * (i + 0.5) / folds
        d = Vector((math.cos(a), math.sin(a), 0))
        sweep(m, 'dark', [d * 0.021 + Z * (hem - 0.012), d * 0.017 + Z * (hem + 0.008), d * 0.0165 + Z * (hem + 0.02)], [(0.0045, 0.0045), (0.004, 0.004), (0.003, 0.003)], side=Vector((-d.y, d.x, 0)), n=6, steps=2)
    lathe(m, 'dark', [(0.012, hem - 0.01), (0.0145, hem), (0.0145, hem + 0.012), (0.01, hem + 0.02), (0.0085, hem + 0.034)], n=20)
    lathe(m, 'chrome', [(0.0052, hem + 0.02), (0.0052, 1.0)], n=12)
    lathe(m, 'dark', [(0.0035, low - 0.045), (0.0045, low - 0.042), (0.006, low - 0.002), (0.0085, low + 0.006)], n=16)
    # 彎把手
    bow = [(0.0425 - 0.0425 * math.cos(a), 0, 1.09 + 0.0425 * math.sin(a)) for a in [math.pi * i / 8 for i in range(9)]]
    sweep(m, 'tint', [(0, 0, 0.972), (0, 0, 1.03), *bow, (0.0845, 0, 1.066)], [(0.0165, 0.0165)] * 11 + [(0.015, 0.015)], e=1, n=16, steps=4)
    return m.finish(60)


# ---------------- 乖乖 ----------------
def pillow_bag(name, material):
    """Snack bag lying on its back seam. The print reads from the -X end; left half of the picture is the front."""
    m = Model(name)
    length, width, height, crimp = 0.32, 0.225, 0.082, 0.013
    rows, half = 92, 36
    body = length / 2 - crimp

    def point(i, j):
        x = -length / 2 + length * i / rows
        s = min(1.0, abs(x) / body)
        full = (1 - s ** 2.6) ** 0.62  # 0 at the sealed ends
        side = j / half  # 0..1 over the front, 1..2 back underneath
        t = 1 - 2 * side if side <= 1 else 2 * side - 3
        t = math.copysign(1 - (1 - abs(t)) ** 1.35, t)
        half_width = width / 2 * (1 - 0.085 * full)
        rise = (1 - abs(t) ** 2.5) ** 0.6 * full
        near = math.exp(-((1 - s) / 0.26) ** 2)
        end = 1 if x > 0 else 2
        pleat = noise.noise(Vector((t * 5.5, end * 7.3, 0.4 + s * 0.5))) + 0.6 * noise.noise(Vector((t * 13, end * 3.1, s * 0.8)))
        puff = 1 + 0.42 * near * pleat + 0.1 * noise.noise(Vector((x * 11, t * 2.2, 3)))
        z = height * 0.72 * rise * puff if side <= 1 else -height * 0.28 * rise * (1 + 0.3 * near * pleat)
        flat = 0.0011 * (1 - full) * (1 if side <= 1 else -1)
        droop = -0.010 * max(0, (abs(x) - body * 0.86) / (length / 2 - body * 0.86)) ** 1.3
        ragged = 0.0016 * (1 if j % 2 else -1) if i in (0, rows) else 0
        crimped = 0.0007 * math.sin(i * math.pi) if s >= 1 else 0
        return Vector((x + ragged, t * half_width, height * 0.28 * 0.86 + z + flat + droop + crimped)), Vector((side / 2, i / rows))
    table = [[point(i, j) for j in range(2 * half + 1)] for i in range(rows + 1)]
    m.mark = 2
    m.grid([[p for p, _ in row[:-1]] for row in table], material, uv=lambda i, j: table[i][j][1])
    obj = m.finish(80)
    calm = lambda p: min(1.0, max(0.0, body - 0.006 - abs(p.x)) / 0.05)  # keep the two layers of the seal apart
    displaced(obj, lambda p: calm(p) * (0.0022 * noise.noise(p * 26) - 0.0014 * max(0, crease(p, 11, 2) - 0.5) * 2))
    for v in obj.data.vertices:
        v.co.z = max(0.0, v.co.z)
    return obj


def build_all():
    items = [
        monitor(), keyboard(), laptop(), mouse(), tower(),
        tumbler('tumbler'), tumbler('tumblerOpen', lidded=False), flask(), cup(), mug(),
        fan('fan', 'blade'), fan('fanDark', 'tint'), umbrella(),
        pillow_bag('kuaikuai', 'snack'), pillow_bag('snackBag', 'pouch'),
    ]
    return {o.name: o for o in items}
