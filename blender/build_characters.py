#!/usr/bin/env python3
"""Blender build of the two characters from 붉은 방 구라 주사위 (the dealer and the player).

Everything is modeled procedurally with Blender's own tools: low-poly cages with
Subdivision Surface, Solidify, Shrinkwrap, an armature with weighted vertex groups,
and Principled BSDF materials. Running it writes a .blend, a rigged .glb and Cycles renders.

    pip install bpy pillow numpy
    python build_characters.py --out OUT_DIR [--font BlackHanSans-Regular.ttf]

or, with a Blender install:  blender -b -P build_characters.py -- --out OUT_DIR
"""
import sys, os, math, argparse
import bpy, bmesh
from mathutils import Vector, Matrix
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
ap = argparse.ArgumentParser()
ap.add_argument('--out', default='out')
ap.add_argument('--font', default='')
ap.add_argument('--samples', type=int, default=96)
ap.add_argument('--scale', type=float, default=1.0, help='render resolution scale')
ap.add_argument('--only', default='', help='comma list of render names to make (default: all)')
ap.add_argument('--no-export', action='store_true')
ARGS = ap.parse_args(argv)
OUT = os.path.abspath(ARGS.out)
TEX = os.path.join(OUT, 'textures')
os.makedirs(TEX, exist_ok=True)

# ---------------------------------------------------------------- small helpers
def lin(c):
    c /= 255.0
    return c / 12.92 if c <= .04045 else ((c + .055) / 1.055) ** 2.4

def rgba(h, a=1.0):
    h = h.lstrip('#')
    return (lin(int(h[0:2], 16)), lin(int(h[2:4], 16)), lin(int(h[4:6], 16)), a)

def lerp(a, b, t): return a + (b - a) * t
def clamp(x, a, b): return max(a, min(b, x))
def smooth01(t): t = clamp(t, 0, 1); return t * t * (3 - 2 * t)
def V(*a): return Vector(a[0] if len(a) == 1 else a)

class Part:
    """Mesh data before it becomes a Blender object: verts, quads, per-corner UVs,
    per-vertex bone weights and a per-vertex tint (used by the skin shader)."""
    def __init__(s, name, verts, faces, mat, uvs=None, weights=None, smooth=True,
                 subsurf=(0, 0), solidify=0.0, tint=None, mats=None, mat_idx=None):
        s.name, s.verts, s.faces, s.mat, s.uvs = name, [Vector(v) for v in verts], [tuple(f) for f in faces], mat, uvs
        s.weights = weights if weights is not None else [{} for _ in verts]
        if isinstance(s.weights, str):
            s.weights = [{s.weights: 1.0} for _ in verts]
        s.smooth, s.subsurf, s.solidify, s.tint = smooth, subsurf, solidify, tint
        s.mats, s.mat_idx = mats, mat_idx
        s.extra = []  # (kind, kwargs) extra modifiers

    def transform(s, M):
        s.verts = [M @ v for v in s.verts]
        return s

    def compact(s):
        used = sorted({i for f in s.faces for i in f})
        remap = {o: n for n, o in enumerate(used)}
        s.verts = [s.verts[i] for i in used]
        s.weights = [s.weights[i] for i in used]
        if s.tint: s.tint = [s.tint[i] for i in used]
        s.faces = [tuple(remap[i] for i in f) for f in s.faces]
        return s

    def mirrored(s, name):
        """Mirror across the character's center plane (X), swap .R/.L bones, keep faces outward."""
        p = Part(name, [Vector((-v.x, v.y, v.z)) for v in s.verts], [tuple(reversed(f)) for f in s.faces], s.mat,
                 uvs=[tuple(reversed(u)) for u in s.uvs] if s.uvs else None,
                 weights=[{side_swap(b): w for b, w in d.items()} for d in s.weights],
                 smooth=s.smooth, subsurf=s.subsurf, solidify=s.solidify, tint=list(s.tint) if s.tint else None,
                 mats=s.mats, mat_idx=list(s.mat_idx) if s.mat_idx else None)
        p.extra = list(s.extra)
        return p

def side_swap(b):
    return b[:-2] + '.L' if b.endswith('.R') else b[:-2] + '.R' if b.endswith('.L') else b

def grid(nu, nv, fn, wrap=True, pole0=None, pole1=None):
    """Quad grid; fn(u, v) -> xyz with u in [0,1) around (wrapped, no seam duplicates) and v in [0,1].
    Optional poles close either end with a triangle fan."""
    cols = nu if wrap else nu + 1
    verts, faces, uvs = [], [], []
    for j in range(nv + 1):
        for i in range(cols):
            verts.append(Vector(fn(i / nu, j / nv)))
    for j in range(nv):
        for i in range(nu):
            a = j * cols + i
            b = j * cols + ((i + 1) % cols if wrap else i + 1)
            faces.append((a, b, b + cols, a + cols))
            uvs.append(((i / nu, j / nv), ((i + 1) / nu, j / nv), ((i + 1) / nu, (j + 1) / nv), (i / nu, (j + 1) / nv)))
    for pole, row, vv in ((pole0, 0, 0.0), (pole1, nv, 1.0)):
        if pole is None: continue
        pi = len(verts); verts.append(Vector(pole))
        for i in range(nu):
            a = row * cols + i; b = row * cols + ((i + 1) % cols if wrap else i + 1)
            faces.append((b, a, pi) if row == 0 else (a, b, pi))
            uvs.append((((i + 1) / nu, vv), (i / nu, vv), ((i + .5) / nu, vv)) if row == 0 else ((i / nu, vv), ((i + 1) / nu, vv), ((i + .5) / nu, vv)))
    return verts, faces, uvs

def disc_grid(n, fn):
    """Pole-free cap: an n x n square grid squeezed onto the unit disc, fn(x, y) -> xyz; uv = disc coords."""
    verts, faces, uvs = [], [], []
    for j in range(n + 1):
        for i in range(n + 1):
            x, y = -1 + 2 * i / n, -1 + 2 * j / n
            dx, dy = x * math.sqrt(1 - y * y / 2), y * math.sqrt(1 - x * x / 2)
            verts.append(Vector(fn(dx, dy)))
    for j in range(n):
        for i in range(n):
            a = j * (n + 1) + i
            faces.append((a, a + 1, a + n + 2, a + n + 1))
    return verts, faces

def tube(points, radius, seg=10, closed_ends=True):
    """Round tube along a polyline (parallel-transport frames)."""
    pts = [Vector(p) for p in points]
    rad = radius if callable(radius) else (lambda t: radius)
    verts, faces = [], []
    t0 = (pts[1] - pts[0]).normalized()
    nrm = t0.orthogonal().normalized()
    n = len(pts)
    for k, p in enumerate(pts):
        t = (pts[min(k + 1, n - 1)] - pts[max(k - 1, 0)]).normalized()
        nrm = (nrm - t * nrm.dot(t)).normalized()
        b = t.cross(nrm)
        r = rad(k / (n - 1))
        for i in range(seg):
            a = 2 * math.pi * i / seg
            verts.append(p + (nrm * math.cos(a) + b * math.sin(a)) * r)
    for k in range(n - 1):
        for i in range(seg):
            a = k * seg + i; b = k * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
    if closed_ends:
        for k, p in ((0, pts[0]), (n - 1, pts[-1])):
            ci = len(verts); verts.append(p.copy())
            for i in range(seg):
                a = k * seg + i; b = k * seg + (i + 1) % seg
                faces.append((b, a, ci) if k == 0 else (a, b, ci))
    return verts, faces

# ---------------------------------------------------------------- textures (drawn like the game's canvas textures)
FONT = ARGS.font if ARGS.font and os.path.exists(ARGS.font) else None
NAVY = '#1a2848'
BAF = [.04, .175, .31, .445, .58, .715, .85]   # quilting baffle seams, as height fractions of the jacket

def font(sz):
    try:
        return ImageFont.truetype(FONT, sz) if FONT else ImageFont.load_default(size=sz)
    except Exception:
        return ImageFont.load_default()

def jacket_print(path, num, col, zip_col):
    JW, JH = 2048, 1024
    vy = lambda v: (1 - v) * JH
    im = Image.new('RGB', (JW, JH), NAVY)
    g = ImageDraw.Draw(im, 'RGBA')
    for y in range(JH):  # soft top-to-bottom falloff
        a = int(lerp(9, -36, y / JH))
        g.line([(0, y), (JW, y)], fill=(255, 255, 255, a) if a > 0 else (0, 0, 0, -a))
    g.rectangle([0, vy(.04), JW, JH], fill='#141a3c')                      # ribbed hem band
    for x in range(0, JW, 12): g.rectangle([x, vy(.04), x + 4, JH], fill=(0, 0, 0, 90))
    for t in BAF[1:]:                                                        # stitched baffle seams
        y = vy(t); g.rectangle([0, y - 4, JW, y + 4], fill=(6, 9, 28, 215))
        for x in range(0, JW, 20):
            g.rectangle([x, y - 10, x + 10, y - 8], fill=(160, 175, 235, 40)); g.rectangle([x + 10, y + 8, x + 20, y + 10], fill=(160, 175, 235, 40))
    for u, s in ((.37, -1), (.63, 1)):                                      # welt pockets with zip pulls
        g.line([(u * JW, vy(.1)), ((u + s * .03) * JW, vy(.34))], fill='#070a1c', width=10)
        g.rectangle([(u + s * .03) * JW - 6, vy(.34), (u + s * .03) * JW + 6, vy(.34) + 28], fill=zip_col)
    zx, zb = JW / 2, vy(.04)                                                # zipper tape + teeth
    g.rectangle([zx - 16, 0, zx + 16, zb], fill='#0a0d20')
    for y in range(2, int(zb), 8):
        o = 2 if (y // 8) % 2 else -2
        g.rectangle([zx - 8 + o, y, zx + 6 + o, y + 4], fill=zip_col)
    f = font(150)                                                           # chest number
    g.text((.585 * JW, vy(.648)), num, font=f, anchor='mm', fill=col, stroke_width=16, stroke_fill='#0b1026')
    im.save(path)

def jacket_bump(path):
    JW, JH = 2048, 1024
    vy = lambda v: (1 - v) * JH
    im = Image.new('L', (JW, JH), 128)
    g = ImageDraw.Draw(im)
    for x in range(0, JW, 14): g.line([(x, 0), (x, JH)], fill=118)
    for y in range(0, JH, 14): g.line([(0, y), (JW, y)], fill=118)
    for t in BAF: g.rectangle([0, vy(t) - 4, JW, vy(t) + 4], fill=40)
    g.rectangle([JW / 2 - 14, 0, JW / 2 + 14, vy(.04)], fill=70)
    for x in range(0, JW, 12): g.rectangle([x, vy(.04), x + 5, JH], fill=60)
    im = im.filter(ImageFilter.GaussianBlur(1.2))
    im.save(path)

def ripstop(path):
    im = Image.new('L', (256, 256), 128); g = ImageDraw.Draw(im)
    for i in range(0, 256, 32): g.line([(i, 0), (i, 256)], fill=96, width=2); g.line([(0, i), (256, i)], fill=96, width=2)
    rng = np.random.default_rng(3)
    a = np.array(im, dtype=np.float32) + rng.normal(0, 6, (256, 256))
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(.6)).save(path)

def pants_print(path):
    im = Image.new('RGB', (1024, 256), '#171e42'); g = ImageDraw.Draw(im)
    rng = np.random.default_rng(5)
    a = np.array(im, dtype=np.float32) + rng.normal(0, 3.5, (256, 1024, 1))
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)); g = ImageDraw.Draw(im)
    for c in (.25,):  # double stripe down the outer side seam (u = .25 is the outside of the right leg)
        for o in (-15, 9):
            x = c * 1024 + o; g.rectangle([x, 0, x + 6, 256], fill='#d9d3c5')
    im.save(path)

LEDE = {'dot': ['.###.', '.###.', '.###.', '.....'], 'closed': ['.....', '.....', '#####', '.....'],
        'happy': ['.....', '.###.', '#...#', '.....'], 'angry': ['##...', '.###.', '..###', '..##.'],
        'o': ['.###.', '#...#', '#...#', '.###.'], 'bar': ['.....', '#####', '.###.', '.....']}
LEDM = {'line': ['..........', '..######..', '..........', '..........'],
        'smile': ['#........#', '.#......#.', '..######..', '..........'],
        'smirk': ['..........', '.......##.', '.######...', '..........'],
        'grille': ['##########', '..........', '##########', '..........'],
        'grin': ['##########', '##########', '.########.', '..######..']}

def led_face(path, el, er, mo):
    """20 x 11 LED matrix on black, lit cells white with a soft halo (emission texture of the visor)."""
    S = 1024; LCW, LCH, LGX, LGY = 44, 37, 20, 11
    X0, Y0 = S / 2 - LGX * LCW / 2, 500 - LGY * LCH / 2
    base = Image.new('RGB', (S, S), (0, 0, 0)); g = ImageDraw.Draw(base)
    for y in range(LGY):
        for x in range(LGX):
            g.rounded_rectangle([X0 + x * LCW + 6, Y0 + y * LCH + 6, X0 + (x + 1) * LCW - 6, Y0 + (y + 1) * LCH - 6], 5, fill=(7, 7, 9))
    cells = []
    def put(sp, ox, oy, mir):
        for j, row in enumerate(sp):
            for i in range(len(row)):
                if row[len(row) - 1 - i if mir else i] == '#': cells.append((ox + i, oy + j))
    put(LEDE[el], 3, 1, False); put(LEDE[er], 12, 1, True); put(LEDM[mo], 5, 6, False)
    lit = Image.new('L', (S, S), 0); gl = ImageDraw.Draw(lit)
    for x, y in cells:
        gl.rounded_rectangle([X0 + x * LCW + 6, Y0 + y * LCH + 6, X0 + (x + 1) * LCW - 6, Y0 + (y + 1) * LCH - 6], 6, fill=255)
    halo = lit.filter(ImageFilter.GaussianBlur(9))
    a = np.array(base, dtype=np.float32)
    l = np.array(lit, dtype=np.float32)[..., None] / 255
    h = np.array(halo, dtype=np.float32)[..., None] / 255
    a = a + l * 255 + h * np.array([90, 92, 100]) * .55
    Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).save(path)

def load_img(path, color=True):
    im = bpy.data.images.load(path, check_existing=True)
    if not color:
        im.colorspace_settings.name = 'Non-Color'
    im.pack()
    return im

# ---------------------------------------------------------------- materials
def new_mat(name):
    m = bpy.data.materials.new(name)
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBsdfPrincipled')
    return m, nt, b

def setp(b, **kw):
    names = {'color': 'Base Color', 'rough': 'Roughness', 'metal': 'Metallic', 'spec': 'Specular IOR Level',
             'coat': 'Coat Weight', 'coat_rough': 'Coat Roughness', 'sheen': 'Sheen Weight', 'sheen_rough': 'Sheen Roughness',
             'sss': 'Subsurface Weight', 'sss_scale': 'Subsurface Scale', 'sss_radius': 'Subsurface Radius',
             'emit_color': 'Emission Color', 'emit': 'Emission Strength', 'sheen_tint': 'Sheen Tint'}
    for k, v in kw.items():
        b.inputs[names[k]].default_value = v

def bump(nt, b, height_socket, strength, dist):
    n = nt.nodes.new('ShaderNodeBump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist
    nt.links.new(height_socket, n.inputs['Height'])
    nt.links.new(n.outputs['Normal'], b.inputs['Normal'])
    return n

def img_node(nt, img, uv_scale=None):
    t = nt.nodes.new('ShaderNodeTexImage'); t.image = img
    if uv_scale:
        tc = nt.nodes.new('ShaderNodeTexCoord'); mp = nt.nodes.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (uv_scale[0], uv_scale[1], 1)
        nt.links.new(tc.outputs['UV'], mp.inputs['Vector']); nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
    return t

MATS = {}
def build_materials():
    jacket_bump(os.path.join(TEX, 'jacket_bump.png')); ripstop(os.path.join(TEX, 'ripstop.png')); pants_print(os.path.join(TEX, 'pants.png'))
    jacket_print(os.path.join(TEX, 'jacket_dealer.png'), '0', '#e3262f', '#c41622')
    jacket_print(os.path.join(TEX, 'jacket_player.png'), '1', '#f1e7d6', '#b9c0cc')
    led_face(os.path.join(TEX, 'led_dealer.png'), 'dot', 'dot', 'smirk')
    led_face(os.path.join(TEX, 'led_player.png'), 'bar', 'bar', 'grille')
    jb = load_img(os.path.join(TEX, 'jacket_bump.png'), False)
    rs = load_img(os.path.join(TEX, 'ripstop.png'), False)

    def nylon(name, col, rough=.38, scale=(6, 6)):
        m, nt, b = new_mat(name)
        setp(b, color=rgba(col), rough=rough, spec=.5, coat=.14, coat_rough=.25, sheen=.08, sheen_rough=.4)
        t = img_node(nt, rs, scale); bump(nt, b, t.outputs['Color'], .25, .002)
        return m
    for who in ('dealer', 'player'):
        m, nt, b = new_mat('Jacket_' + who)
        t = img_node(nt, load_img(os.path.join(TEX, f'jacket_{who}.png')))
        nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
        setp(b, rough=.36, spec=.5, coat=.16, coat_rough=.22, sheen=.08, sheen_rough=.4)
        tb = img_node(nt, jb)
        mix = nt.nodes.new('ShaderNodeMath'); mix.operation = 'ADD'
        tr = img_node(nt, rs, (22, 11))
        mul = nt.nodes.new('ShaderNodeMath'); mul.operation = 'MULTIPLY'; mul.inputs[1].default_value = .35
        nt.links.new(tr.outputs['Color'], mul.inputs[0]); nt.links.new(tb.outputs['Color'], mix.inputs[0]); nt.links.new(mul.outputs[0], mix.inputs[1])
        bump(nt, b, mix.outputs[0], .45, .003)
        MATS['jacket_' + who] = m

        m, nt, b = new_mat('Visor_' + who)
        t = img_node(nt, load_img(os.path.join(TEX, f'led_{who}.png')))
        setp(b, color=(0, 0, 0, 1), rough=.06, spec=.7, coat=1.0, coat_rough=.02, emit=5.0)
        nt.links.new(t.outputs['Color'], b.inputs['Emission Color'])
        MATS['visor_' + who] = m

        m, nt, b = new_mat('Zip_' + who)
        setp(b, color=rgba('#c41622' if who == 'dealer' else '#b9c0cc'), metal=.3 if who == 'dealer' else .9, rough=.3)
        MATS['zip_' + who] = m

    MATS['sleeve'] = nylon('Sleeve', NAVY, .36, (9, 18))
    MATS['hood'] = nylon('Hood', '#172446', .5, (10, 10))
    MATS['rim'] = nylon('HoodRim', '#1e2d57', .5, (30, 3))
    m, nt, b = new_mat('Rib'); setp(b, color=rgba('#141a3c'), rough=.85, sheen=.6, sheen_rough=.5); MATS['rib'] = m
    m, nt, b = new_mat('Pants'); t = img_node(nt, load_img(os.path.join(TEX, 'pants.png'))); nt.links.new(t.outputs['Color'], b.inputs['Base Color'])
    setp(b, rough=.7, sheen=.5, sheen_rough=.45); tr = img_node(nt, rs, (14, 30)); bump(nt, b, tr.outputs['Color'], .15, .002); MATS['pants'] = m
    m, nt, b = new_mat('ShoeUpper'); setp(b, color=rgba('#24262d'), rough=.55, spec=.45, coat=.1)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 900; bump(nt, b, nz.outputs['Fac'], .12, .001); MATS['shoe'] = m
    m, nt, b = new_mat('ShoeSole'); setp(b, color=rgba('#ebe6db'), rough=.72); MATS['sole'] = m
    m, nt, b = new_mat('Laces'); setp(b, color=rgba('#f3f0e8'), rough=.85, sheen=.4); MATS['lace'] = m
    m, nt, b = new_mat('Cord'); setp(b, color=rgba('#d4cdbd'), rough=.75, sheen=.4); MATS['cord'] = m
    m, nt, b = new_mat('Aglet'); setp(b, color=rgba('#c6c8ce'), metal=1.0, rough=.25); MATS['aglet'] = m
    m, nt, b = new_mat('Neck'); setp(b, color=rgba('#0a0c18'), rough=.95); MATS['dark'] = m

    def skin(name, col):
        m, nt, b = new_mat(name)
        setp(b, color=rgba(col), rough=.46, spec=.5, sss=.3, sss_scale=.004, sss_radius=(1.0, .37, .2), sheen=.12, sheen_rough=.3)
        # flush toward knuckles and fingertips, painted into the 'tint' attribute by the hand builder
        at = nt.nodes.new('ShaderNodeAttribute'); at.attribute_name = 'tint'
        mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
        mx.inputs[6].default_value = rgba(col); mx.inputs[7].default_value = (1.0, .74, .7, 1)
        nt.links.new(at.outputs['Fac'], mx.inputs[0]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        # pores and fine creases
        n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 2600; n1.inputs['Detail'].default_value = 4
        n2 = nt.nodes.new('ShaderNodeTexVoronoi'); n2.inputs['Scale'].default_value = 1500
        ad = nt.nodes.new('ShaderNodeMath'); ad.operation = 'ADD'
        nt.links.new(n1.outputs['Fac'], ad.inputs[0]); nt.links.new(n2.outputs['Distance'], ad.inputs[1])
        bump(nt, b, ad.outputs[0], .09, .0004)
        return m
    MATS['skin_dealer'] = skin('Skin_dealer', '#b98d73')
    MATS['skin_player'] = skin('Skin_player', '#ab785a')
    m, nt, b = new_mat('Nail'); setp(b, rough=.22, spec=.6, coat=.6, coat_rough=.08, sss=.15, sss_scale=.002)
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['UV'], sep.inputs[0])
    ramp = nt.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = .0; ramp.color_ramp.elements[0].color = rgba('#e7c2b8')
    ramp.color_ramp.elements[1].position = .3; ramp.color_ramp.elements[1].color = rgba('#c99084')
    e = ramp.color_ramp.elements.new(.86); e.color = rgba('#c99488')
    e = ramp.color_ramp.elements.new(1.0); e.color = rgba('#efe2d6')
    nt.links.new(sep.outputs['Y'], ramp.inputs[0]); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    MATS['nail'] = m

# ---------------------------------------------------------------- the hand: one box-modeled cage on a subdivision surface
# right hand, hand space: +x thumb side, +y back of the hand, +z toward the fingertips; wrist joint at z = -.085
K = 1.16  # cage oversize: the subdivided limit surface sits inside its cage
FING = [  # knuckle x/z, splay, phalanx lengths, base/tip radius
    dict(n='index', x=.0305, z=.041, sp=.045, L=(.040, .024, .019), r=(.0093, .0079)),
    dict(n='middle', x=.0100, z=.045, sp=.0, L=(.044, .028, .020), r=(.0097, .0082)),
    dict(n='ring', x=-.0100, z=.042, sp=-.035, L=(.041, .026, .019), r=(.0092, .0078)),
    dict(n='pinky', x=-.0295, z=.034, sp=-.085, L=(.032, .019, .017), r=(.0081, .0069)),
]
THUMB = dict(p0=(.024, -.012, -.050), d=(.30, -.36, .88), up=(.8, .58, -.1), L=(.044, .032, .027))

def finger_frame(f):
    s = f['sp']
    return V(f['x'], 0, f['z']), V(math.sin(s), 0, math.cos(s)), V(math.cos(s), 0, -math.sin(s)), V(0, 1, 0)

def thumb_frame():
    d = V(THUMB['d']).normalized(); up = V(THUMB['up']); up = (up - d * up.dot(d)).normalized()
    return V(THUMB['p0']), d, up.cross(d), up   # origin, z (along), x (across), y (nail side)

def build_hand(side='R'):
    S = '.' + side
    verts, wts, tint, faces = [], [], [], []
    def add(p, w, t=0.0):
        verts.append(V(p)); wts.append(w); tint.append(t); return len(verts) - 1
    cols = [3, 2, 1, 0]                       # columns by ascending x: pinky, ring, middle, index
    bw, h0 = .0093, .0088
    fx = []
    for fi in cols:
        f = FING[fi]; fx += [f['x'] - bw, f['x'], f['x'] + bw]
    xm = max(abs(fx[0]), abs(fx[-1]))
    # palm rings, wrist to knuckles: z, half-width, back height, palm-side depth, weights
    PR = [(-.140, .0255, .0160, .0170, {'forearm' + S: 1}),
          (-.110, .0285, .0158, .0172, {'forearm' + S: .8, 'hand' + S: .2}),
          (-.085, .0340, .0168, .0205, {'forearm' + S: .35, 'hand' + S: .65}),
          (-.060, .0395, .0165, .0215, {'hand' + S: 1}),
          (-.033, .0425, .0160, .0200, {'hand' + S: 1}),
          (-.006, .0440, .0155, .0185, {'hand' + S: 1}),
          (.019, .0435, .0150, .0170, {'hand' + S: 1})]
    rings = []
    for k, (z, hx, tp, bt, w) in enumerate(PR):
        ring = [None] * 24
        for i in range(12):
            t = fx[i] / xm; x = t * hx
            prof = .42 + .58 * math.sqrt(max(0, 1 - abs(t) ** 2.4))
            yt = tp * prof
            if k >= 4: yt += .0016 * math.exp(-((x - fx[[1, 4, 7, 10][min(3, i // 3)]] * hx / xm) / .006) ** 2) * (k - 3) / 3  # extensor tendons
            yb = -bt * prof
            if k in (2, 3, 4) and x < 0: yb -= .0045 * math.exp(-((x + .026) / .014) ** 2) * (1.0 if k == 3 else .7)  # hypothenar pad
            if k in (4, 5): yb += .0035 * math.exp(-(x / .018) ** 2)       # palm hollow
            if k == 6: yb -= .0022                                         # pads under the knuckles
            zt = z + (.004 * (1 - prof) if k == 6 else 0)
            ring[i] = add((x, yt, zt), dict(w), .05)
            ring[23 - i] = add((x, yb, z), dict(w), .12 if k >= 3 else .05)
        rings.append(ring)
    # knuckle ring: each finger gets three verts on the back and three on the palm side; small webs between fingers
    front = [None] * 24
    for c, fi in enumerate(cols):
        f = FING[fi]; o, d, xa, ya = finger_frame(f); bone = f['n'] + '_01' + S
        w = {'hand' + S: .5, bone: .5}
        for j, (dx, top, bot, dz_t, dz_b) in enumerate(((-bw, .92, -.98, -.004, .006), (0, 1.32, -1.1, .0, .008), (bw, .92, -.98, -.004, .006))):
            front[3 * c + j] = add(o + xa * dx + ya * (h0 * top) + d * dz_t, dict(w), .35 if j == 1 else .2)
            front[23 - (3 * c + j)] = add(o + xa * dx + ya * (h0 * bot) + d * dz_b, dict(w), .25)
    rings.append(front)
    # thumb base: four palm faces on the thumb side near the wrist are opened up for the thumb
    skip = {(3, 11), (4, 11), (3, 12), (4, 12)}   # (ring, loop edge index)
    for k in range(len(rings) - 1):
        A, B = rings[k], rings[k + 1]
        for i in range(24):
            if (k, i) in skip: continue
            j = (i + 1) % 24
            faces.append((A[i], A[j], B[j], B[i]))
    for c in range(3):  # webs
        faces.append((front[3 * c + 2], front[3 * c + 3], front[23 - (3 * c + 3)], front[23 - (3 * c + 2)]))
    # fingers
    nails = []
    for c, fi in enumerate(cols):
        f = FING[fi]; o, d, xa, ya = finger_frame(f); L0, L1, L2 = f['L']; r0, r1 = f['r']
        ra, rb = lerp(r0, r1, .4), lerp(r0, r1, .75); Lt = L0 + L1 + L2
        b1, b2, b3 = (f['n'] + '_0%d' % i + S for i in (1, 2, 3))
        spec = [  # distance, radius, knuckle bump on top, pad below, weights, flush
            (.30 * L0, lerp(r0, ra, .3) * .98, .05, .05, {b1: .92, 'hand' + S: .08}, .12),
            (.70 * L0, lerp(r0, ra, .7) * .93, .02, .06, {b1: 1}, .1),
            (L0, ra * 1.05, .22, .0, {b1: .5, b2: .5}, .55),
            (L0 + .48 * L1, lerp(ra, rb, .5) * .93, .02, .08, {b2: 1}, .15),
            (L0 + L1, rb * 1.02, .16, .0, {b2: .5, b3: .5}, .5),
            (L0 + L1 + .40 * L2, r1 * 1.04, .0, .2, {b3: 1}, .55),
            (L0 + L1 + .76 * L2, r1 * .92, -.04, .12, {b3: 1}, .75),
            (Lt - .0022, r1 * .52, -.1, .0, {b3: 1}, .8)]
        prev = [front[3 * c], front[3 * c + 1], front[3 * c + 2], front[23 - (3 * c + 2)], front[23 - (3 * c + 1)], front[23 - 3 * c]]
        for dd, r, kt, kb, w, fl in spec:
            wd, hh = r * K * 1.06, r * K * .9
            pts = [(-wd, hh), (0, hh * (1.12 + kt)), (wd, hh), (wd, -hh), (0, -hh * (1.08 + kb)), (-wd, -hh)]
            cur = [add(o + d * dd + xa * px + ya * py, dict(w), fl) for px, py in pts]
            for j in range(6):
                faces.append((prev[j], prev[(j + 1) % 6], cur[(j + 1) % 6], cur[j]))
            prev = cur
        faces.append((prev[0], prev[1], prev[4], prev[5])); faces.append((prev[1], prev[2], prev[3], prev[4]))
        nails.append(dict(bone=b3, o=o, d=d, x=xa, y=ya, d0=L0 + L1 + .34 * L2, d1=Lt - .0008, w=r1 * 1.42, h=r1 * .97))
    # thumb: an eight-sided loop bridged out of the opened palm faces
    base = [rings[3][11], rings[4][11], rings[5][11], rings[5][12], rings[5][13], rings[4][13], rings[3][13], rings[3][12]]
    p0, dz, dx, dy = thumb_frame(); T0, T1, T2 = THUMB['L']; Tt = T0 + T1 + T2
    tb = ['thumb_0%d' % i + S for i in (1, 2, 3)]
    tspec = [  # distance, half-width, half-thickness, offset toward the palm, weights, flush
        (.012, .0175, .0150, -.0045, {'hand' + S: .55, tb[0]: .45}, .1),
        (.027, .0145, .0125, -.0015, {tb[0]: .9, 'hand' + S: .1}, .1),
        (T0, .0124, .0112, .0, {tb[0]: .5, tb[1]: .5}, .45),
        (T0 + .5 * T1, .0110, .0097, .0, {tb[1]: 1}, .2),
        (T0 + T1, .0114, .0099, .0, {tb[1]: .5, tb[2]: .5}, .5),
        (T0 + T1 + .42 * T2, .0112, .0098, -.0006, {tb[2]: 1}, .6),
        (T0 + T1 + .78 * T2, .0094, .0080, -.0004, {tb[2]: 1}, .75),
        (Tt - .0022, .0054, .0042, .0, {tb[2]: 1}, .8)]
    def tring(dd, hw, ht, off, sh, sgn):
        return [p0 + dz * dd + dy * off + dx * (hw * K * math.cos(sgn * 2 * math.pi * j / 8 + sh)) + dy * (ht * K * math.sin(sgn * 2 * math.pi * j / 8 + sh)) for j in range(8)]
    best = None
    for sgn in (1, -1):
        for q in range(32):
            sh = 2 * math.pi * q / 32
            pts = tring(*tspec[0][:4], sh, sgn)
            e = sum((pts[j] - verts[base[j]]).length_squared for j in range(8))
            if best is None or e < best[0]: best = (e, sh, sgn)
    _, sh, sgn = best
    prev = base
    for dd, hw, ht, off, w, fl in tspec:
        cur = [add(p, dict(w), fl) for p in tring(dd, hw, ht, off, sh, sgn)]
        for j in range(8):
            faces.append((prev[j], prev[(j + 1) % 8], cur[(j + 1) % 8], cur[j]))
        prev = cur
    faces += [(prev[0], prev[1], prev[2], prev[3]), (prev[0], prev[3], prev[4], prev[7]), (prev[4], prev[5], prev[6], prev[7])]
    nails.append(dict(bone=tb[2], o=p0, d=dz, x=dx, y=dy, d0=T0 + T1 + .3 * T2, d1=Tt - .0008, w=.0112 * 1.3, h=.0098 * 1.0))
    p = Part('Hand' + S, verts, faces, None, weights=wts, subsurf=(2, 3), tint=tint)
    p.compact()
    return p, nails

def build_nails(nails, side='R'):
    """Nail plates: curved grids laid on each fingertip, later shrink-wrapped onto the subdivided skin."""
    parts = []
    for k, n in enumerate(nails):
        nx, nz = 6, 7
        verts, faces, uvs = [], [], []
        for j in range(nz + 1):
            t = j / nz
            for i in range(nx + 1):
                s = -1 + 2 * i / nx
                rnd = math.sqrt(max(0, 1 - max(0, (t - .55) / .45) ** 2.2)) if t > .55 else 1.0  # rounded free edge
                bas = .85 + .15 * math.sqrt(max(0, 1 - (1 - t / .2) ** 2)) if t < .2 else 1.0   # cuticle arc
                x = s * n['w'] / 2 * min(rnd, 1) * bas
                y = n['h'] * K * .95 + .0015 - (s * s) * n['w'] * .2
                verts.append(n['o'] + n['d'] * lerp(n['d0'], n['d1'], t) + n['x'] * x + n['y'] * y)
        for j in range(nz):
            for i in range(nx):
                a = j * (nx + 1) + i
                faces.append((a, a + 1, a + nx + 2, a + nx + 1))
                uvs.append(((i / nx, j / nz), ((i + 1) / nx, j / nz), ((i + 1) / nx, (j + 1) / nz), (i / nx, (j + 1) / nz)))
        p = Part('Nail_%d.%s' % (k, side), verts, faces, None, uvs=uvs, weights=n['bone'], subsurf=(1, 2))
        p.cast = n['y']
        parts.append(p)
    return parts

# ---------------------------------------------------------------- Blender objects
def make_obj(p, coll, arm=None, mat=None, shrink_target=None):
    me = bpy.data.meshes.new(p.name)
    me.from_pydata([tuple(v) for v in p.verts], [], p.faces)
    me.validate(clean_customdata=False)
    if p.uvs:
        uv = me.uv_layers.new(name='UVMap')
        flat = [c for f in p.uvs for c in f]
        uv.data.foreach_set('uv', [x for c in flat for x in c])
    if p.tint:
        ca = me.color_attributes.new('tint', 'FLOAT_COLOR', 'POINT')
        ca.data.foreach_set('color', [x for t in p.tint for x in (t, t, t, 1.0)])
    bm = bmesh.new(); bm.from_mesh(me)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    mats = p.mats or [mat or p.mat]
    for m in mats: me.materials.append(m)
    if p.mat_idx: me.polygons.foreach_set('material_index', p.mat_idx)
    if p.smooth: me.shade_smooth()
    if getattr(p, 'sharp', None): me.set_sharp_from_angle(angle=math.radians(p.sharp))
    ob = bpy.data.objects.new(p.name, me); coll.objects.link(ob)
    groups = {}
    for i, d in enumerate(p.weights):
        for b, w in d.items():
            if w <= 0: continue
            g = groups.get(b) or ob.vertex_groups.new(name=b); groups[b] = g
            g.add([i], w, 'REPLACE')
    if arm is not None:
        m = ob.modifiers.new('Armature', 'ARMATURE'); m.object = arm
    if shrink_target is not None:
        m = ob.modifiers.new('Shrinkwrap', 'SHRINKWRAP'); m.target = shrink_target
        m.wrap_method = 'PROJECT'; m.use_negative_direction = True; m.use_positive_direction = True; m.offset = .0003
    if p.solidify:
        m = ob.modifiers.new('Solidify', 'SOLIDIFY'); m.thickness = p.solidify; m.offset = -1; m.use_even_offset = True
    for kind, kw in p.extra:
        m = ob.modifiers.new(kind.title(), kind)
        for k, v in kw.items(): setattr(m, k, v)
    if p.subsurf[1]:
        m = ob.modifiers.new('Subdivision', 'SUBSURF'); m.levels, m.render_levels = p.subsurf
    return ob

# ---------------------------------------------------------------- body (Blender: Z up, the character faces -Y)
ZB = .90                                   # the jacket's origin height (the game's body origin)
def g2b(x, y, z, oy=ZB): return Vector((x, -z, oy + y))   # game body space -> Blender

SH = V(-.21, 0, 1.335)                     # right shoulder joint
def arm_frame():
    up = V(-math.sin(math.radians(23)), -math.sin(math.radians(4)), -math.cos(math.radians(23))).normalized()
    E = SH + up * .29
    fo = V(-math.sin(math.radians(19)), -math.sin(math.radians(17)), -math.cos(math.radians(19))).normalized()
    W = E + fo * .24
    z = fo; y = V(-1, .32, 0); y = (y - z * y.dot(z)).normalized(); x = y.cross(z)
    M = Matrix((x, y, z)).transposed()     # columns: thumb, back of hand, fingers
    return E, W, M

def hand_to_world(W, M):
    return lambda p: W + M @ (V(p) - V(0, 0, -.085))

def bafF(t):
    for i in range(len(BAF) - 1):
        if BAF[i] <= t <= BAF[i + 1]:
            return math.sin(math.pi * (t - BAF[i]) / (BAF[i + 1] - BAF[i])) ** .55
    return 0.0

def SE(t, n): return math.copysign(abs(t) ** (2 / n), t)

def torso(who):
    def fn(u, v):
        th = (u - .5) * math.pi * 2; st, ct = math.sin(th), math.cos(th); s = min(v, .85) / .85
        a1 = .19 + .036 * s ** 1.3; b1 = .128 + .014 * math.sin(math.pi * s * .9); n = 2.5
        if v <= .85:
            y = -.03 + s * .5; a, b = a1, b1; d = -.007 if v < .04 else .013 * bafF(v) - .004
        else:
            al = (v - .85) / .15 * math.pi / 2; c = math.cos(al)
            y = .47 + .075 * math.sin(al); a = .086 + (a1 - .086) * c; b = .078 + (b1 - .078) * c; n = 2 + .5 * c; d = -.004 * c
        d -= .006 * math.exp(-(th / .04) ** 2) * (1 if v < .95 else 0)          # zipper channel
        return g2b((a + d) * SE(st, n), y, (b + d) * SE(ct, n))
    verts, faces, uvs = grid(96, 84, fn)
    wts = []
    for v in verts:
        y = v.z - ZB; c = smooth01((y - .2) / .18); h = smooth01((.12 - y) / .14)
        wts.append({'chest': c, 'spine': max(0, 1 - c - h), 'hips': h})
    p = Part('Jacket', verts, faces, MATS['jacket_' + who], uvs=uvs, weights=wts, subsurf=(0, 1))
    return p

def lathe(prof, seg, a0, a1, M=lambda p: p, closed=False):
    """Revolve (r, y) points around game-space y; angle 0 faces forward (game +z). closed: the profile is a loop."""
    verts, faces = [], []
    for j in range(seg + 1):
        a = a0 + (a1 - a0) * j / seg
        for r, y in prof:
            verts.append(M(Vector((r * math.sin(a), y, r * math.cos(a)))))
    n = len(prof)
    for j in range(seg):
        for i in range(n if closed else n - 1):
            a = j * n + i; b = j * n + (i + 1) % n
            faces.append((a, b, b + n, a + n))
    return verts, faces

def collar_parts(who):
    bm = lambda p: g2b(p.x, p.y, p.z)
    prof = [(.088, .47), (.108, .475), (.122, .5), (.127, .55), (.121, .592), (.106, .607), (.092, .602), (.086, .56)]
    verts, faces = lathe(prof, 44, .3, math.pi * 2 - .3, bm, closed=True)
    n = len(prof)
    faces.append(tuple(range(n)))                                       # cap both ends of the open collar
    faces.append(tuple(44 * n + i for i in reversed(range(n))))
    col = Part('Collar', verts, faces, MATS['sleeve'], weights=[{'neck': .4, 'chest': .6}] * len(verts), subsurf=(0, 1))
    dv, df = lathe([(.116, .64), (.136, .585), (.165, .53), (.19, .48)], 30, 1.75, math.pi * 2 - 1.75, lambda p: g2b(p.x, p.y, p.z * .74))
    drape = Part('HoodDrape', dv, df, MATS['hood'], weights='chest', solidify=.006, subsurf=(0, 1))
    nv, nf, _ = grid(24, 1, lambda u, v: g2b(lerp(.068, .072, v) * math.sin(u * 6.283), .45 + .2 * (1 - v), lerp(.068, .072, v) * math.cos(u * 6.283)))
    neck = Part('Neck', nv, nf, MATS['dark'], weights='neck')
    zv = [g2b(x, y, z) for x, y, z in ((-.006, .439, .146), (.006, .439, .146), (.006, .465, .142), (-.006, .465, .142),
                                       (-.006, .439, .140), (.006, .439, .140), (.006, .465, .136), (-.006, .465, .136))]
    zf = [(0, 1, 2, 3), (5, 4, 7, 6), (4, 5, 1, 0), (3, 2, 6, 7), (4, 0, 3, 7), (1, 5, 6, 2)]
    zp = Part('ZipPull', zv, zf, MATS['zip_' + who], weights='chest', smooth=False)
    zp.extra.append(('BEVEL', dict(width=.0012, segments=2)))
    return [col, drape, neck, zp]

HEAD_O, HEAD_S = (0, .725, .005), 1.08
def h2b(x, y, z): return g2b(x * HEAD_S + HEAD_O[0], y * HEAD_S + HEAD_O[1], z * HEAD_S + HEAD_O[2])

def head_parts(who):
    HR = (.152, .168, .158); C0 = .111; t0 = math.acos(C0 / HR[2])
    def hood(u, v):
        th = t0 + v * (math.pi - t0); ph = u * math.pi * 2
        x, y, z = math.sin(th) * math.cos(ph) * HR[0], math.sin(th) * math.sin(ph) * HR[1], math.cos(th) * HR[2]
        bk, up, lo = max(0, -z / HR[2]), max(0, y / HR[1]), max(0, -y / HR[1])
        y += .018 * bk * up * up; z -= .014 * bk * up                                  # soft peak at the back
        f = .0035 * math.sin(math.atan2(x, -z) * 9) * bk * (1 - up)                   # folds falling down the back
        l = math.hypot(x, z) or 1; x += x / l * f; z += z / l * f
        x *= 1 + .06 * lo * lo * clamp((.08 - z) / .06, 0, 1)                         # widening toward the shoulders
        return h2b(x, y, z)
    nv = 40
    hv, hf, _ = grid(64, nv - 1, lambda u, v: hood(u, v * (nv - 1) / nv), pole1=hood(0, 1))
    hoodp = Part('Hood', hv, hf, MATS['hood'], weights='head', solidify=.007, subsurf=(1, 2))
    ra, rb, tr = HR[0] * math.sin(t0), HR[1] * math.sin(t0), .0105
    rv, rf, ruv = grid(96, 14, lambda u, v: h2b((ra + tr * math.cos(v * 6.283)) * math.cos(u * 6.283), (rb + tr * math.cos(v * 6.283)) * math.sin(u * 6.283), C0 + tr * math.sin(v * 6.283)))
    rf = [f for f in rf]
    # close the tube around v (grid(…) wraps u only): weld the last ring onto the first
    n = 96; last = 14 * n
    rf = [tuple(i - last if i >= last else i for i in f) for f in rf]
    rim = Part('HoodRim', rv, rf, MATS['rim'], weights='head', subsurf=(1, 2)); rim.compact()
    def visor(dx, dy):
        r = min(1.0, math.hypot(dx, dy)); th = r * .755; ph = math.atan2(dy, dx)
        return (math.sin(th) * math.cos(ph) * .143, math.sin(th) * math.sin(ph) * .157, math.cos(th) * .151)
    vv, vf = disc_grid(28, lambda dx, dy: visor(dx, dy))
    vuv = [tuple((.5 + vv[i][0] / .21, .512 + vv[i][1] / .21) for i in f) for f in vf]
    vis = Part('Visor', [h2b(*p) for p in vv], vf, MATS['visor_' + who], uvs=vuv, weights='head', subsurf=(1, 2))
    parts = [hoodp, rim, vis]
    for s in (-1, 1):  # drawstrings with metal aglets
        pts = [h2b(s * .04, -.11, .106), h2b(s * .043, -.135, .117), h2b(s * .046, -.155, .124), h2b(s * .048, -.178, .13), h2b(s * .05, -.2, .134)]
        cv, cf = tube(pts, .0032, 10)
        parts.append(Part('Cord%+d' % s, cv, cf, MATS['cord'], weights='head'))
        av, af = tube([h2b(s * .05, -.199, .134), h2b(s * .05, -.222, .134)], lambda t: lerp(.0043, .0037, t), 14)
        parts.append(Part('Aglet%+d' % s, av, af, MATS['aglet'], weights='head'))
    return parts

def sleeve_parts():
    """Puffer sleeve along shoulder -> elbow -> wrist (right arm), quilted baffles, ribbed cuff."""
    E, W, M = arm_frame()
    up = (E - SH).normalized(); fo = (W - E).normalized()
    up_prof = [(0, .06), (.18, .058), (.45, .053), (.8, .047), (1, .045)]
    fo_prof = [(0, .046), (.22, .048), (.6, .041), (.92, .035), (1, .034)]
    def pr(prof, v):
        for i in range(len(prof) - 1):
            a, ra = prof[i]; b, rb = prof[i + 1]
            if v <= b: return lerp(ra, rb, smooth01((v - a) / (b - a)))
        return prof[-1][1]
    rings = []  # (center, tangent, radius, flatten, weights)
    nu, nf = 26, 24
    start = SH - up * .03
    for k in range(nu + 1):
        v = k / nu; c = start.lerp(E, v); f = (v * 2) % 1
        r = pr(up_prof, v) * (1 + .09 * (math.sin(math.pi * f) ** .6 - .5)) * 1.04
        w = smooth01((v - .82) / .18) * .5
        rings.append((c, up, r, 0, {'upper_arm.R': 1 - w, 'forearm.R': w}))
    for k in range(1, nf + 1):
        v = k / nf; c = E.lerp(W, v); f = (v * 2) % 1
        r = pr(fo_prof, v) * (1 + .08 * (math.sin(math.pi * f) ** .6 - .5)) * 1.04
        w = .5 + .5 * smooth01(v / .15)
        rings.append((c, fo, r, .2 * v, {'upper_arm.R': 1 - w, 'forearm.R': w}))
    seg = 28
    verts, faces, wts, uvs = [], [], [], []
    nrm = V(0, -1, 0)
    for k, (c, t, r, fz, w) in enumerate(rings):
        if 0 < k < len(rings) - 1:
            t = (rings[k + 1][0] - rings[k - 1][0]).normalized()
        nrm = (nrm - t * nrm.dot(t)).normalized(); b = t.cross(nrm)
        for i in range(seg):
            a = 2 * math.pi * i / seg
            verts.append(c + (nrm * math.cos(a) * (1 - fz) + b * math.sin(a)) * r); wts.append(dict(w))
    for k in range(len(rings) - 1):
        for i in range(seg):
            a = k * seg + i; b_ = k * seg + (i + 1) % seg
            faces.append((a, b_, b_ + seg, a + seg))
            uvs.append(((i / seg, k / 40), ((i + 1) / seg, k / 40), ((i + 1) / seg, (k + 1) / 40), (i / seg, (k + 1) / 40)))
    sl = Part('Sleeve.R', verts, faces, MATS['sleeve'], uvs=uvs, weights=wts, subsurf=(1, 2))
    # shoulder puff (covers where the sleeve meets the jacket)
    def sph(u, v):
        v = (v * 14 + 1) / 16
        return SH + V(.012, 0, -.006) + V(math.sin(v * math.pi) * math.cos(u * 6.283) * .074, math.sin(v * math.pi) * math.sin(u * 6.283) * .07, -math.cos(v * math.pi) * .068)
    sv, sf, suv = grid(32, 14, sph, pole0=SH + V(.012, 0, -.074), pole1=SH + V(.012, 0, .062))
    puff = Part('ShoulderPuff.R', sv, sf, MATS['sleeve'], uvs=suv, weights=[{'upper_arm.R': .6, 'chest': .4}] * len(sv), subsurf=(1, 2))
    # ribbed knit cuff over the wrist
    cv, cf = [], []
    cs, ce = W - fo * .022, W + fo * .011
    nrm = (V(0, -1, 0) - fo * V(0, -1, 0).dot(fo)).normalized(); b = fo.cross(nrm)
    nr, cseg = 6, 64
    for k in range(nr + 1):
        t = k / nr; c = cs.lerp(ce, t); rr = lerp(.0385, .037, t)
        for i in range(cseg):
            a = 2 * math.pi * i / cseg; rib = 1 + .035 * (1 if i % 2 else -1)
            cv.append(c + (nrm * math.cos(a) + b * math.sin(a)) * rr * rib)
    for k in range(nr):
        for i in range(cseg):
            a = k * cseg + i; b_ = k * cseg + (i + 1) % cseg
            cf.append((a, b_, b_ + cseg, a + cseg))
    cuff = Part('Cuff.R', cv, cf, MATS['rib'], weights='forearm.R', solidify=.004, subsurf=(1, 1))
    return [sl, puff, cuff]

def leg_parts():
    H, Kn, A = V(-.1, 0, .97), V(-.106, -.012, .52), V(-.112, -.004, .13)
    prof = [(.97, .098), (.86, .095), (.72, .085), (.56, .072), (.47, .071), (.33, .069), (.2, .062), (.13, .057)]
    def rad(z):
        for i in range(len(prof) - 1):
            za, ra = prof[i]; zb, rb = prof[i + 1]
            if z >= zb: return lerp(ra, rb, smooth01((za - z) / (za - zb)))
        return prof[-1][1]
    n, seg = 44, 32
    verts, faces, uvs, wts = [], [], [], []
    for k in range(n + 1):
        t = k / n; z = lerp(.99, .125, t)
        c = H.lerp(Kn, (H.z - z) / (H.z - Kn.z)) if z > Kn.z else Kn.lerp(A, (Kn.z - z) / (Kn.z - A.z))
        r = rad(z)
        bunch = .004 * smooth01((.3 - z) / .15)                       # fabric bunching above the cuff
        w = smooth01((z - .46) / .12)
        wd = {'thigh.R': w, 'shin.R': 1 - w}
        if z > .9: wd = {'thigh.R': w * .6, 'shin.R': 0, 'hips': .4 * w}
        for i in range(seg):
            a = 2 * math.pi * i / seg
            rr = r * (1 + .0 * math.cos(a)) + bunch * math.sin(a * 5 + z * 60)
            if z < .58 and z > .45: rr += .004 * max(0, math.cos(a)) * math.exp(-((z - .52) / .03) ** 2)  # knee
            verts.append(c + V(-math.sin(a) * rr, -math.cos(a) * rr * .96, 0)); wts.append(dict(wd))
    for k in range(n):
        for i in range(seg):
            a = k * seg + i; b = k * seg + (i + 1) % seg
            faces.append((a, b, b + seg, a + seg))
            uvs.append(((i / seg, k / n), ((i + 1) / seg, k / n), ((i + 1) / seg, (k + 1) / n), (i / seg, (k + 1) / n)))
    leg = Part('Leg.R', verts, faces, MATS['pants'], uvs=uvs, weights=wts, subsurf=(1, 2))
    # ankle rib
    cv, cf = [], []
    for k in range(5):
        z = lerp(.155, .098, k / 4)
        for i in range(56):
            a = 2 * math.pi * i / 56; rr = .058 * (1 + .03 * (1 if i % 2 else -1))
            cv.append(A + V(-math.sin(a) * rr, -math.cos(a) * rr * .95, z - A.z))
    for k in range(4):
        for i in range(56):
            a = k * 56 + i; b = k * 56 + (i + 1) % 56
            cf.append((a, b, b + 56, a + 56))
    cuff = Part('AnkleRib.R', cv, cf, MATS['rib'], weights='shin.R', solidify=.004, subsurf=(1, 1))
    return [leg, cuff]

def hips_part():
    def f_(u, w):
        w = (w * 12 + 1) / 14
        return V(-math.sin(u * 6.283) * math.sin(w * math.pi) * .19, -math.cos(u * 6.283) * math.sin(w * math.pi) * .125 + .005, .96 - math.cos(w * math.pi) * .12)
    v, f, uv = grid(32, 12, f_, pole0=V(0, .005, .84), pole1=V(0, .005, 1.08))
    return Part('Hips', v, f, MATS['pants'], uvs=uv, weights='hips', subsurf=(1, 2))

def curve_mesh(name, pts2d, extrude, bevel, bres=4):
    cu = bpy.data.curves.new(name, 'CURVE'); cu.dimensions = '2D'; cu.fill_mode = 'BOTH'
    cu.extrude = extrude; cu.bevel_depth = bevel; cu.bevel_resolution = bres; cu.resolution_u = 2
    sp = cu.splines.new('POLY'); sp.points.add(len(pts2d) - 1)
    for i, (x, y) in enumerate(pts2d): sp.points[i].co = (x, y, 0, 1)
    sp.use_cyclic_u = True
    ob = bpy.data.objects.new(name, cu); bpy.context.scene.collection.objects.link(ob)
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(ob.evaluated_get(dg))
    verts = [v.co.copy() for v in me.vertices]; faces = [tuple(p.vertices) for p in me.polygons]
    bpy.data.objects.remove(ob); bpy.data.curves.remove(cu); bpy.data.meshes.remove(me)
    return verts, faces

def qcurve(p0, c, p1, n=10):
    return [(lerp(lerp(p0[0], c[0], t), lerp(c[0], p1[0], t), t), lerp(lerp(p0[1], c[1], t), lerp(c[1], p1[1], t), t)) for t in (i / n for i in range(1, n + 1))]

def shoe_parts():
    """Sneaker from extruded side profiles (upper + cupsole), toe and heel tapered, laces and heel tab."""
    up = [(0, .018), (0, .078)] + qcurve((0, .078), (.004, .092), (.03, .088)) + qcurve((.03, .088), (.05, .084), (.062, .074)) + [(.13, .066)] \
        + qcurve((.13, .066), (.2, .056), (.235, .036)) + qcurve((.235, .036), (.252, .026), (.246, .018))
    so = [(-.008, 0), (.25, 0)] + qcurve((.25, 0), (.264, .008), (.258, .024)) + [(.18, .026), (-.008, .032)] + qcurve((-.008, .032), (-.015, .016), (-.008, .0))[:-1]
    A = V(-.112, 0, 0); parts = []
    for name, pts, ext, bev, mat, k in (('ShoeUpper', up, .037, .011, MATS['shoe'], 0), ('Sole', so, .044, .006, MATS['sole'], 1)):
        verts, faces = curve_mesh(name, pts, ext, bev)
        out = []
        for v in verts:
            f, y, w = v.x - .09, v.y, v.z
            s = 1.0
            if f > .08: s *= .7 + .3 * math.cos(min(1, (f - .08) / .095) * math.pi / 2)
            if f < -.06: s *= .86 + .14 * math.cos(min(1, (-.06 - f) / .045) * math.pi / 2)
            if not k: s *= 1 - .3 * clamp((y - .03) / .065, 0, 1)
            out.append(V(A.x + w * s * 1.1, (-f + .012) * 1.1, y * 1.1))
        p = Part(name + '.R', out, faces, mat, weights='foot.R', smooth=True)
        p.sharp = 40
        parts.append(p)
    def box(c, sx, sy, sz, name, mat):
        c = V(c); c = V(A.x + (c.x - A.x) * 1.1, c.y * 1.1, c.z * 1.1); x, y, z = sx * .55, sy * .55, sz * .55
        vs = [c + V(a * x, b * y, d * z) for d in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
        fs = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
        p = Part(name, vs, fs, mat, weights='foot.R', smooth=False); p.extra.append(('BEVEL', dict(width=min(sx, sy, sz) * .3, segments=2)))
        return p
    for i in range(4):
        parts.append(box((A.x, -(-.02 + i * .02) + .012 + .0, .085 - i * .0028 + .003), .036, .006, .005, 'Lace%d.R' % i, MATS['lace']))
    parts.append(box((A.x, .1 + .012, .08), .02, .008, .026, 'HeelTab.R', MATS['sole']))
    return parts

# ---------------------------------------------------------------- armature
LEG = dict(hip=V(-.1, 0, .94), knee=V(-.106, -.012, .52), ankle=V(-.112, -.004, .1), toe=V(-.115, -.15, .025))

def mirror_v(v, side): return V(-v.x, v.y, v.z) if side == 'L' else V(v)

def build_armature(name, coll):
    E, W, M = arm_frame(); hw = hand_to_world(W, M)
    ad = bpy.data.armatures.new(name); ad.display_type = 'OCTAHEDRAL'
    ao = bpy.data.objects.new(name, ad); coll.objects.link(ao); ao.show_in_front = True
    bpy.context.view_layer.update()
    for o in bpy.context.view_layer.objects:
        if o: o.select_set(False)
    bpy.context.view_layer.objects.active = ao; ao.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    eb = ad.edit_bones
    def bone(n, h, t, parent=None, conn=False, roll_to=None):
        b = eb.new(n); b.head = h; b.tail = t
        if parent: b.parent = eb[parent]; b.use_connect = conn
        if roll_to is not None: b.align_roll(roll_to)
        return b
    bone('root', V(0, 0, 0), V(0, .25, 0))
    bone('hips', V(0, 0, .95), V(0, 0, 1.06), 'root', roll_to=V(0, -1, 0))
    bone('spine', V(0, 0, 1.06), V(0, 0, 1.2), 'hips', True, V(0, -1, 0))
    bone('chest', V(0, 0, 1.2), V(0, 0, 1.4), 'spine', True, V(0, -1, 0))
    bone('neck', V(0, 0, 1.4), V(0, 0, 1.53), 'chest', True, V(0, -1, 0))
    bone('head', V(0, 0, 1.53), V(0, 0, 1.84), 'neck', True, V(0, -1, 0))
    dors = M @ V(0, 1, 0)
    for side in ('R', 'L'):
        S = '.' + side; mv = lambda v: mirror_v(v, side)
        bone('shoulder' + S, mv(V(-.03, -.01, 1.37)), mv(SH), 'chest')
        bone('upper_arm' + S, mv(SH), mv(E), 'shoulder' + S, True, V(0, 1, 0))
        bone('forearm' + S, mv(E), mv(W), 'upper_arm' + S, True, V(0, 1, 0))
        f1 = FING[1]
        bone('hand' + S, mv(W), mv(hw((f1['x'], 0, f1['z']))), 'forearm' + S, True, mv(dors))
        for f in FING:
            o, d, xa, ya = finger_frame(f); L0, L1, L2 = f['L']
            js = [o, o + d * L0, o + d * (L0 + L1), o + d * (L0 + L1 + L2)]
            for i in range(3):
                bone(f['n'] + '_0%d' % (i + 1) + S, mv(hw(js[i])), mv(hw(js[i + 1])),
                     'hand' + S if i == 0 else f['n'] + '_0%d' % i + S, i > 0, mv(M @ ya))
        p0, dz, dx, dy = thumb_frame(); T = THUMB['L']
        js = [p0, p0 + dz * T[0], p0 + dz * (T[0] + T[1]), p0 + dz * sum(T)]
        for i in range(3):
            bone('thumb_0%d' % (i + 1) + S, mv(hw(js[i])), mv(hw(js[i + 1])), 'hand' + S if i == 0 else 'thumb_0%d' % i + S, i > 0, mv(M @ dy))
        bone('thigh' + S, mv(LEG['hip']), mv(LEG['knee']), 'hips', roll_to=V(0, -1, 0))
        bone('shin' + S, mv(LEG['knee']), mv(LEG['ankle']), 'thigh' + S, True, V(0, -1, 0))
        bone('foot' + S, mv(LEG['ankle']), mv(LEG['toe']), 'shin' + S, True, V(0, 0, 1))
    bpy.ops.object.mode_set(mode='OBJECT')
    return ao

# ---------------------------------------------------------------- one character
def build_character(who):
    coll = bpy.data.collections.new(who.title()); bpy.context.scene.collection.children.link(coll)
    ao = build_armature(who.title() + '_Rig', coll)
    skin = MATS['skin_' + who]
    E, W, M = arm_frame()
    T = Matrix.Translation(W) @ M.to_4x4() @ Matrix.Translation(V(0, 0, .085))
    hand, nails = build_hand('R'); hand.transform(T)
    nail_parts = [n.transform(T) for n in build_nails(nails, 'R')]
    center = [torso(who), hips_part()] + collar_parts(who) + head_parts(who)
    sided = sleeve_parts() + leg_parts() + shoe_parts()
    objs = {}
    def put(p, mat=None, target=None):
        p.name = who.title() + '_' + p.name
        ob = make_obj(p, coll, ao, mat=mat, shrink_target=target); ob.parent = ao; objs[p.name] = ob
        return ob
    for p in center: put(p)
    for p in sided:
        put(p.mirrored(p.name[:-2] + '.L')); put(p)
    hr = put(hand, skin); hl = put(hand.mirrored('Hand.L'), skin)
    # lay each nail plate onto the subdivided fingertip: cast from above along the back-of-finger direction
    dg = bpy.context.evaluated_depsgraph_get()
    for n in nail_parts:
        d = (M @ n.cast).normalized()
        for i, v in enumerate(n.verts):
            ok, loc, nrm, _ = hr.ray_cast(v + d * .015, -d, distance=.05, depsgraph=dg)
            if ok: n.verts[i] = loc + nrm * .00045
        n.solidify = .0007
        put(n.mirrored(n.name[:-2] + '.L'), MATS['nail']); put(n, MATS['nail'])
    return dict(rig=ao, coll=coll, objs=objs, rig_name=ao.name, coll_name=coll.name)

def rot_world(ao, bn, axis, deg):
    """Rotate a pose bone about an armature-space axis through its head (what R + axis does in the viewport)."""
    pb = ao.pose.bones[bn]; h = pb.head.copy()
    pb.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, V(axis).normalized()) @ Matrix.Translation(-h) @ pb.matrix
    bpy.context.view_layer.update()

def stance(ao, who):
    """Relaxed standing pose for the key art; the dealer opens a hand, palm up, toward the table."""
    rot_world(ao, 'upper_arm.L', (0, 1, 0), 13)
    rot_world(ao, 'forearm.L', (1, 0, 0), -10)
    if who == 'dealer':
        rot_world(ao, 'upper_arm.R', (0, 1, 0), -6); rot_world(ao, 'upper_arm.R', (1, 0, 0), -28)
        rot_world(ao, 'forearm.R', (1, 0, 0), -62); rot_world(ao, 'forearm.R', (0, 0, 1), -18)
        pb = ao.pose.bones['forearm.R']; axis = (pb.tail - pb.head).normalized()
        best = None
        for deg in range(-180, 180, 15):  # twist the forearm until the palm faces up
            rot_world(ao, 'forearm.R', axis, deg)
            hb = ao.pose.bones['hand.R']; dors = (hb.matrix.to_3x3() @ V(0, 0, 1)).normalized()
            if best is None or dors.z < best[0]: best = (dors.z, deg)
            rot_world(ao, 'forearm.R', axis, -deg)
        rot_world(ao, 'forearm.R', axis, best[1])
        rot_world(ao, 'hand.R', (1, 0, 0), 12)
        rot_world(ao, 'head', (0, 1, 0), -7); rot_world(ao, 'neck', (1, 0, 0), 5)
    else:
        rot_world(ao, 'upper_arm.R', (0, 1, 0), -13)
        rot_world(ao, 'forearm.R', (1, 0, 0), -10)
        rot_world(ao, 'head', (0, 1, 0), 6); rot_world(ao, 'neck', (1, 0, 0), -3)

CURL = {'index': (.16, .26, .14), 'middle': (.22, .34, .16), 'ring': (.28, .4, .18), 'pinky': (.36, .46, .22), 'thumb': (.08, .26, .3)}
def pose_hands(ao, amount=1.0, spread=None):
    """Natural finger cascade. The sign of each curl is measured on the rig, so it holds on both sides."""
    bpy.context.view_layer.update()
    for side in ('R', 'L'):
        S = '.' + side
        for n, angs in CURL.items():
            for i, a in enumerate(angs):
                bn = '%s_0%d%s' % (n, i + 1, S); pb = ao.pose.bones[bn]; pb.rotation_mode = 'XYZ'
                pb.rotation_euler = (0, 0, 0); bpy.context.view_layer.update()
                before = pb.tail.copy(); dors = (pb.matrix.to_3x3() @ V(0, 0, 1)).normalized()
                pb.rotation_euler = (.3, 0, 0); bpy.context.view_layer.update()
                sign = -1 if (pb.tail - before).dot(dors) > 0 else 1
                pb.rotation_euler = (sign * a * amount, 0, 0); bpy.context.view_layer.update()
    bpy.context.view_layer.update()

# ---------------------------------------------------------------- studio, renders, exports
def look_at(ob, target):
    ob.rotation_euler = (V(target) - ob.location).to_track_quat('-Z', 'Y').to_euler()

def area(name, loc, target, power, size, color, size_y=None):
    l = bpy.data.lights.new(name, 'AREA'); l.energy = power; l.color = color
    if size_y: l.shape = 'RECTANGLE'; l.size = size; l.size_y = size_y
    else: l.size = size
    o = bpy.data.objects.new(name, l); bpy.context.scene.collection.objects.link(o); o.location = loc; look_at(o, target)
    return o

def studio():
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.samples = ARGS.samples
    sc.cycles.use_adaptive_sampling = True; sc.cycles.use_denoising = True; sc.cycles.denoiser = 'OPENIMAGEDENOISE'
    sc.cycles.max_bounces = 8; sc.cycles.diffuse_bounces = 3; sc.cycles.glossy_bounces = 3
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    w = bpy.data.worlds[0] if bpy.data.worlds else bpy.data.worlds.new('World'); sc.world = w
    nt = w.node_tree; bg = next(n for n in nt.nodes if n.bl_idname == 'ShaderNodeBackground')
    bg.inputs['Color'].default_value = rgba('#0d0b0d'); bg.inputs['Strength'].default_value = .6
    # floor: dark lacquered boards stand-in, slightly glossy so the figures sit in a pool of reflection
    me = bpy.data.meshes.new('Floor'); bm = bmesh.new(); bmesh.ops.create_circle(bm, cap_ends=True, segments=64, radius=12); bm.to_mesh(me); bm.free()
    fl = bpy.data.objects.new('Floor', me); sc.collection.objects.link(fl)
    m, nt, b = new_mat('Floor'); setp(b, color=rgba('#1a1214'), rough=.42, spec=.4)
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = 3; nz.inputs['Detail'].default_value = 6
    ramp = nt.nodes.new('ShaderNodeValToRGB'); ramp.color_ramp.elements[0].color = rgba('#140e10'); ramp.color_ramp.elements[1].color = rgba('#24181b')
    nt.links.new(nz.outputs['Fac'], ramp.inputs[0]); nt.links.new(ramp.outputs['Color'], b.inputs['Base Color'])
    me.materials.append(m)
    # back wall: deep red, like the game's room, falling off into darkness
    wv, wf, _ = grid(1, 1, lambda u, v: V(lerp(-8, 8, u), 4.5, lerp(0, 6, v)), wrap=False)
    wm = bpy.data.meshes.new('Backdrop'); wm.from_pydata([tuple(v) for v in wv], [], wf)
    wo = bpy.data.objects.new('Backdrop', wm); sc.collection.objects.link(wo)
    m, nt, b = new_mat('Backdrop'); setp(b, color=rgba('#2a0a0e'), rough=.9); wm.materials.append(m)
    k = area('Key', V(-2.0, -2.3, 3.3), V(0, 0, 1.1), 300, 1.4, (1, .9, .8)); k.data.shape = 'DISK'
    area('Fill', V(2.4, -2.0, 1.5), V(0, 0, 1.0), 60, 2.2, (.75, .82, 1))
    area('RimRed', V(-1.6, 1.7, 2.1), V(0, 0, 1.1), 420, .45, (1, .28, .2), 2.2)
    area('RimCool', V(1.7, 1.5, 2.0), V(0, 0, 1.1), 220, .45, (.82, .86, 1), 2.2)
    area('Top', V(0, -.3, 3.3), V(0, 0, 1.0), 70, 1.6, (1, .96, .92))
    area('WallWash', V(0, 2.8, 4.2), V(0, 4.5, 1.5), 220, 3.0, (1, .35, .3))
    cam = bpy.data.objects.new('Camera', bpy.data.cameras.new('Camera')); sc.collection.objects.link(cam); sc.camera = cam
    return cam

def render(name, cam, loc, target, lens, rx, ry):
    if ARGS.only and name not in ARGS.only.split(','): return None
    sc = bpy.context.scene
    cam.location = loc; look_at(cam, target); cam.data.lens = lens
    sc.render.resolution_x, sc.render.resolution_y = int(rx * ARGS.scale), int(ry * ARGS.scale)
    path = os.path.join(OUT, 'renders', name + '.png'); sc.render.filepath = path
    bpy.ops.render.render(write_still=True)
    glow(path)
    return path

def glow(path):
    """Soft bloom around the LED pixels (what a camera lens does with a bright screen in a dark room)."""
    im = Image.open(path).convert('RGB'); a = np.asarray(im, dtype=np.float32) / 255
    lum = a.max(axis=2); hi = np.clip((lum - .82) / .18, 0, 1)[..., None] * a
    b = Image.fromarray((hi * 255).astype(np.uint8))
    s = max(im.size) / 1000
    bl = np.asarray(b.filter(ImageFilter.GaussianBlur(6 * s)), dtype=np.float32) / 255 * .8 + np.asarray(b.filter(ImageFilter.GaussianBlur(22 * s)), dtype=np.float32) / 255 * .6
    out = 1 - (1 - a) * (1 - bl)
    Image.fromarray((np.clip(out, 0, 1) * 255).astype(np.uint8)).save(path)

def set_visible(chars, show):
    for who, c in chars.items():
        hide = who not in show
        for ob in list(c['coll'].all_objects):
            ob.hide_render = hide or ob.type == 'ARMATURE'
            ob.hide_viewport = hide

def export_glb(c, path):
    coll = bpy.data.collections[c['coll_name']]; ao = bpy.data.objects[c['rig_name']]
    ao.data.pose_position = 'REST'; rot, loc = ao.rotation_euler.copy(), ao.location.copy()
    ao.rotation_euler = (0, 0, 0); ao.location = (0, 0, 0)
    objs = list(coll.all_objects)            # snapshot: changing visibility rebuilds the collection cache
    for ob in objs: ob.hide_viewport = False
    bpy.context.view_layer.update()
    names = {o.name for o in objs}
    for ob in list(bpy.context.view_layer.objects): ob.select_set(ob.name in names)
    bpy.context.view_layer.objects.active = ao
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', use_selection=True, export_apply=True, export_skins=True,
                              export_animations=False, export_yup=True)
    ao.data.pose_position = 'POSE'; ao.rotation_euler = rot; ao.location = loc

def main():
    for ob in list(bpy.data.objects): bpy.data.objects.remove(ob)
    for coll in list(bpy.data.collections): bpy.data.collections.remove(coll)
    os.makedirs(os.path.join(OUT, 'renders'), exist_ok=True)
    build_materials()
    chars = {who: build_character(who) for who in ('dealer', 'player')}
    for c in chars.values(): pose_hands(c['rig'])
    cam = studio()
    sheet = {}
    views = (('front', 0), ('three_quarter', -32), ('side', -90), ('back', 180))
    for who, c in chars.items():
        set_visible(chars, {who})
        for vn, deg in views:
            c['rig'].rotation_euler = (0, 0, math.radians(deg))
            p = render('%s_%s' % (who, vn), cam, V(0, -4.7, 1.02), V(0, 0, .93), 75, 640, 960)
            if p: sheet[(who, vn)] = p
        c['rig'].rotation_euler = (0, 0, 0)
    # hands: the dealer's right hand from the front and from the back of the hand
    set_visible(chars, {'dealer'})
    E, W, M = arm_frame(); hc = W + (M @ V(0, 0, 1)) * .07
    render('hand_front', cam, hc + V(-.32, -.62, .16), hc + V(.01, 0, -.01), 85, 1000, 1000)
    render('hand_back', cam, hc + V(-.68, .18, .1), hc + V(0, 0, -.01), 85, 1000, 1000)
    render('head', cam, V(.3, -1.25, 1.72), V(0, 0, 1.6), 85, 900, 900)
    # both characters together
    set_visible(chars, {'dealer', 'player'})
    rest = {w: {pb.name: pb.matrix_basis.copy() for pb in c['rig'].pose.bones} for w, c in chars.items()}
    for w, c in chars.items(): stance(c['rig'], w)
    chars['dealer']['rig'].location = (-.5, .25, 0); chars['dealer']['rig'].rotation_euler = (0, 0, math.radians(-14))
    chars['player']['rig'].location = (.52, -.1, 0); chars['player']['rig'].rotation_euler = (0, 0, math.radians(18))
    render('duo', cam, V(.2, -4.3, 1.25), V(0, 0, 1.0), 45, 1600, 1100)
    for w, c in chars.items():
        for pb in c['rig'].pose.bones: pb.matrix_basis = rest[w][pb.name]
    chars['dealer']['rig'].location = chars['player']['rig'].location = (0, 0, 0)
    chars['dealer']['rig'].rotation_euler = chars['player']['rig'].rotation_euler = (0, 0, 0)
    set_visible(chars, {'dealer', 'player'})
    chars['player']['rig'].location = (1.2, 0, 0)
    if not ARGS.no_export:
        set_visible(chars, {'dealer', 'player'})
        bpy.ops.file.pack_all()
        bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'characters.blend'), compress=True)
        for who, c in chars.items():
            export_glb(c, os.path.join(OUT, who + '.glb'))
    return sheet

if __name__ == '__main__':
    main()
