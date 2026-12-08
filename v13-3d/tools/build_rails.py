"""STOMPED V9 : rails de snowpark / street, plus longs, plus bas, avec de très gros tubes noirs.

  blender --background --factory-startup --python build_rails.py [-- dossier_apercus]

Sorties (../assets_v10) : rails_pack.glb + rails_meta.json (mêmes noms de champs que la v7).
Repère de chaque rail : x = travers, y = distance le long de la pente (le début est à y = 0), z = hauteur.
Le sommet du rail (là où on glisse) suit exactement la courbe « ctrl » du fichier meta, utilisée par la physique.
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)


def lin(hexa):
    def c(v):
        v /= 255.0
        return v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4
    return (c(int(hexa[1:3], 16)), c(int(hexa[3:5], 16)), c(int(hexa[5:7], 16)), 1.0)


MATS = {  # nom : (couleur, rugosité, métal)
    'RailChrome': ('#d9e2ee', 0.22, 0.92), 'RailLegs': ('#59647a', 0.55, 0.15), 'BoxDeckWhite': ('#f2f5fa', 0.30, 0.0),
    'BoxSlick': ('#cfe3f6', 0.18, 0.0), 'BoxEdgeDark': ('#171c28', 0.5, 0.2),
    'PaintRed': ('#f03d2e', 0.38, 0.1), 'PaintBlue': ('#2487fa', 0.38, 0.1), 'PaintYellow': ('#fac21f', 0.38, 0.1),
    'PaintGreen': ('#1fcc8f', 0.38, 0.1), 'PaintOrange': ('#fa7019', 0.38, 0.1), 'PaintPink': ('#f0386f', 0.38, 0.1),
    'PaintCyan': ('#1fd6e0', 0.38, 0.1), 'PaintViolet': ('#8a5bff', 0.38, 0.1), 'PaintLime': ('#a6e22e', 0.38, 0.1),
    'PaintBlack': ('#15171c', 0.30, 0.35),
}

# id, nom, forme, paint, largeur (m), isBox, rideOn, ctrl [(s, hauteur du dessus)]
def arch(length, base, peak, n=15):
    return [(length * i / n, base + (peak - base) * math.sin(math.pi * i / n) ** 0.9) for i in range(n + 1)]


RAILS = [
    # boîtes (plus longues, posées plus bas)
    ('box_flat', 'Flat Box', 'box', 'PaintBlue', 0.62, True, True, [(0, 0.40), (22.0, 0.40)]),
    ('box_kink', 'Kinked Box', 'box', 'PaintOrange', 0.55, True, False, [(0, 0.80), (7.5, 0.80), (19.0, 0.30)]),
    ('box_step', 'Step-Down Box', 'box', 'PaintGreen', 0.50, True, False, [(0, 0.92), (6.5, 0.92), (7.3, 0.62), (15.5, 0.62), (16.3, 0.32), (23.0, 0.32)]),
    # très gros tubes noirs (style street / park)
    ('tube_fat', 'Fat Black Tube', 'tube', 'PaintBlack', 0.34, False, False, [(0, 0.60), (22.0, 0.60)]),
    ('tube_xl', 'XL Black Tube', 'tube', 'PaintBlack', 0.46, False, False, [(0, 0.66), (28.0, 0.66)]),
    ('tube_down', 'Black Down Tube', 'tube', 'PaintBlack', 0.36, False, False, [(0, 0.98), (9.0, 0.98), (24.0, 0.40)]),
    ('tube_kink', 'Black Kink Tube', 'tube', 'PaintBlack', 0.32, False, False, [(0, 0.55), (8.0, 0.55), (12.0, 0.95), (18.0, 0.95), (25.0, 0.45)]),
    # gros tuyaux ronds noirs posés directement au sol (sans pieds)
    ('tube_ground', 'Ground Black Pipe', 'tube', 'PaintBlack', 0.46, False, True, [(0, 0.46), (24.0, 0.46)]),
    ('tube_ground_kink', 'XL Ground Pipe', 'tube', 'PaintBlack', 0.56, False, True, [(0, 0.56), (9.0, 0.56), (14.5, 0.84), (24.0, 0.56)]),
    # quelques rails fins pour la variété
    ('round_down', 'Down Rail', 'tube', 'PaintViolet', 0.065, False, False, [(0, 0.98), (22.0, 0.42)]),
    ('flat_down', 'Flat-Down Rail', 'tube', 'PaintYellow', 0.07, False, False, [(0, 0.70), (8.0, 0.70), (21.0, 0.26)]),
    ('rainbow', 'Rainbow Rail', 'tube', 'PaintPink', 0.07, False, False, arch(24.0, 0.60, 2.0)),
    ('square_kink', 'Square Kink', 'square', 'PaintCyan', 0.09, False, False, [(0, 0.70), (6.0, 0.70), (14.0, 0.38), (22.0, 0.38)]),
    ('double_kink', 'Double Kink', 'tube', 'PaintLime', 0.07, False, False, [(0, 0.62), (5.5, 0.62), (10.0, 1.20), (14.5, 1.20), (21.0, 0.50)]),
]


def ctrl_height(ctrl, s):
    if s <= ctrl[0][0]:
        return ctrl[0][1]
    for (a, ha), (b, hb) in zip(ctrl, ctrl[1:]):
        if s <= b:
            return ha + (hb - ha) * (s - a) / (b - a)
    return ctrl[-1][1]


def smooth_path(ctrl, step=0.2, win=0.7):
    """Courbe visible : la ligne « ctrl » avec des angles arrondis (la physique reste sur les segments droits)."""
    L = ctrl[-1][0]
    n = int(round(L / step))
    ss = [L * i / n for i in range(n + 1)]
    raw = [ctrl_height(ctrl, s) for s in ss]
    k = max(1, int(win / step))
    out = []
    for i in range(n + 1):
        lo, hi = max(0, i - k), min(n, i + k)
        out.append(sum(raw[lo:hi + 1]) / (hi - lo + 1))
    out[0], out[-1] = raw[0], raw[-1]
    return ss, out


class Builder:
    def __init__(self):
        self.bm = bmesh.new()
        self.mats = []

    def mat(self, name):
        if name not in self.mats:
            self.mats.append(name)
        return self.mats.index(name)

    def quad(self, p, name):
        try:
            f = self.bm.faces.new([self.bm.verts.new(v) for v in p])
        except ValueError:
            return
        f.material_index = self.mat(name)
        f.smooth = False

    def tri(self, p, name):
        f = self.bm.faces.new([self.bm.verts.new(v) for v in p])
        f.material_index = self.mat(name)

    def box(self, c, size, name, rot=0.0):
        """Pavé axé sur x/y/z centré en c, tourné de rot autour de X."""
        sx, sy, sz = (size[0] / 2, size[1] / 2, size[2] / 2)
        cs, sn = math.cos(rot), math.sin(rot)
        def P(x, y, z):
            return (c[0] + x, c[1] + y * cs - z * sn, c[2] + y * sn + z * cs)
        v = [P(-sx, -sy, -sz), P(sx, -sy, -sz), P(sx, sy, -sz), P(-sx, sy, -sz), P(-sx, -sy, sz), P(sx, -sy, sz), P(sx, sy, sz), P(-sx, sy, sz)]
        for idx in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (2, 3, 7, 6), (1, 2, 6, 5), (0, 4, 7, 3)):
            self.quad([v[i] for i in idx], name)

    def cyl(self, a, b, r, name, sides=8):
        a, b = Vector(a), Vector(b)
        axis = (b - a).normalized()
        ref = Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
        u = axis.cross(ref).normalized()
        w = axis.cross(u).normalized()
        ring = lambda p: [p + (u * math.cos(2 * math.pi * i / sides) + w * math.sin(2 * math.pi * i / sides)) * r for i in range(sides)]
        ra, rb = ring(a), ring(b)
        for i in range(sides):
            j = (i + 1) % sides
            self.quad([ra[i], rb[i], rb[j], ra[j]], name)


def section(kind, w, top_color, deck):
    """Contour du profil (u = travers, v = hauteur sous le dessus) avec la matière de chaque arête."""
    if kind == 'tube':
        r = w / 2
        return [(r * math.sin(a), -r + r * math.cos(a), top_color) for a in [2 * math.pi * i / 14 for i in range(14)]], True
    if kind == 'square':
        q = w / 2
        return [(-q, 0, top_color), (q, 0, top_color), (q, -w, top_color), (-q, -w, top_color)], True
    # boîte : dessus blanc avec bande « slick », flancs peints, petit chanfrein
    h, t = w / 2, 0.34
    ch = 0.03
    return [(-h + ch, 0, deck), (h - ch, 0, deck), (h, -ch, top_color), (h, -t, top_color), (-h, -t, top_color), (-h, -ch, top_color)], True


def build_rail(spec):
    rid, label, shape, paint, w, is_box, ride_on, ctrl = spec
    B = Builder()
    ss, hs = smooth_path(ctrl)
    vw = max(w, 0.12) if shape == 'tube' else (max(w, 0.14) if shape == 'square' else w)   # épaisseur visible (la physique garde w)
    prof, closed = section(shape, vw, paint, 'BoxDeckWhite')
    if shape == 'tube':
        prof = [(u, v, paint) for u, v, _ in prof]
    rings = []
    for i, (s, h) in enumerate(zip(ss, hs)):
        j0, j1 = max(0, i - 1), min(len(ss) - 1, i + 1)
        th = math.atan2(hs[j1] - hs[j0], ss[j1] - ss[j0])
        n = Vector((0, -math.sin(th), math.cos(th)))          # normale du chemin (vers le haut)
        t = Vector((0, math.cos(th), math.sin(th)))
        top = Vector((0, s, h))
        rings.append([(top + Vector((u, 0, 0)) + n * v, m) for u, v, m in prof])
    for a, b in zip(rings, rings[1:]):
        for k in range(len(prof)):
            k2 = (k + 1) % len(prof)
            B.quad([a[k][0], b[k][0], b[k2][0], a[k2][0]], a[k][1])
    # bouchons (début et fin)
    for ring, rev in ((rings[0], True), (rings[-1], False)):
        pts = [p for p, _ in ring]
        B.quad(list(reversed(pts)) if rev else pts, paint if shape != 'tube' else paint) if len(pts) == 4 else B.bm.faces.new([B.bm.verts.new(p) for p in (reversed(pts) if rev else pts)]).__setattr__('material_index', B.mat(paint))
    if is_box:                                                  # bande de glisse centrale
        for a, b in zip(rings, rings[1:]):
            B.quad([a[0][0] * 0 + Vector((-w * 0.18, 0, 0.001)) + (a[0][0] - Vector((-w / 2 + 0.03, 0, 0))),
                    a[1][0] * 0 + Vector((w * 0.18, 0, 0.001)) + (a[1][0] - Vector((w / 2 - 0.03, 0, 0))),
                    b[1][0] * 0 + Vector((w * 0.18, 0, 0.001)) + (b[1][0] - Vector((w / 2 - 0.03, 0, 0))),
                    b[0][0] * 0 + Vector((-w * 0.18, 0, 0.001)) + (b[0][0] - Vector((-w / 2 + 0.03, 0, 0)))], 'BoxSlick')
    # supports (ignorés pour les gros tuyaux posés directement au sol)
    L = ss[-1]
    if not rid.startswith('tube_ground'):
        n_sup = max(2, int(L / 2.8) + 1)
        for i in range(n_sup):
            s = L * (0.06 + 0.88 * i / (n_sup - 1))
            h = ctrl_height(ctrl, s)
            under = h - (0.34 if is_box else vw)
            if is_box:
                for sx in (-1, 1):
                    B.box((sx * (w / 2 - 0.09), s, under / 2 - 0.02), (0.07, 0.10, under + 0.0), 'RailLegs')
                B.box((0, s, -0.08), (w + 0.34, 0.34, 0.14), 'RailLegs')
            else:
                foot = 0.2 + vw * 0.8
                lr = max(0.04, vw * 0.16)
                for sx in (-1, 1):
                    B.cyl((sx * foot, s, -0.16), (sx * vw * 0.2, s, under + vw * 0.6), lr, 'RailLegs')
                    B.box((sx * foot, s, -0.12), (0.22 + vw * 0.4, 0.22 + vw * 0.4, 0.12), 'RailLegs')
    bm = B.bm
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(rid + '_Mesh')
    bm.to_mesh(me)
    n_tris = sum(len(p.vertices) - 2 for p in me.polygons)
    bm.free()
    for name in B.mats:
        me.materials.append(material(name))
    ob = bpy.data.objects.new(rid, me)
    bpy.context.collection.objects.link(ob)
    meta = dict(id=rid, label=label, isBox=is_box, rideOn=ride_on, cannon=False, isWall=False, w=w, len=L,
                shape=shape, ctrl=[[round(s, 3), round(h, 3)] for s, h in ctrl])
    print('RAIL %-12s %-6s largeur %.3f m longueur %.1f m triangles %d' % (rid, shape, w, L, n_tris))
    return ob, meta


_materials = {}
def material(name):
    if name not in _materials:
        c, rough, metal = MATS[name]
        m = bpy.data.materials.new(name)
        m.use_nodes = True
        b = m.node_tree.nodes.get('Principled BSDF')
        b.inputs['Base Color'].default_value = lin(c)
        b.inputs['Roughness'].default_value = rough
        b.inputs['Metallic'].default_value = metal
        m.diffuse_color = lin(c)
        m.use_backface_culling = False
        _materials[name] = m
    return _materials[name]


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metas, objs = [], []
    for spec in RAILS:
        ob, meta = build_rail(spec)
        metas.append(meta)
        objs.append(ob)
    with open(os.path.join(OUT, 'rails_meta.json'), 'w', encoding='utf-8') as fh:
        json.dump(metas, fh, separators=(',', ':'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'rails_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_materials='EXPORT')
    for i, ob in enumerate(objs):
        ob.location = ((i % 3) * 3.0, (i // 3) * 20.0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'rails_pack.blend'))
    if PREVIEW:
        sc = bpy.context.scene
        sc.render.engine = 'BLENDER_WORKBENCH'
        sc.display.shading.light = 'STUDIO'
        sc.display.shading.color_type = 'MATERIAL'
        sc.display.shading.show_cavity = True
        sc.world = bpy.data.worlds.new('w')
        sc.world.color = (0.55, 0.62, 0.74)
        ground = bpy.data.objects.new('g', bpy.data.meshes.new('g'))
        bm = bmesh.new()
        bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=40)
        bm.to_mesh(ground.data); bm.free()
        ground.location = (3, 20, -0.02)
        sc.collection.objects.link(ground)
        gm = bpy.data.materials.new('snow'); gm.diffuse_color = (0.9, 0.93, 1.0, 1)
        ground.data.materials.append(gm)
        cam = bpy.data.cameras.new('c')
        cam.lens = 40
        co = bpy.data.objects.new('c', cam)
        sc.collection.objects.link(co)
        sc.camera = co
        sc.render.resolution_x, sc.render.resolution_y = 1500, 800
        co.location = (-14, -22, 13)
        co.rotation_euler = (Vector((3, 18, 1.0)) - co.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, 'rails_v9.png')
        bpy.ops.render.render(write_still=True)


main()
