"""STOMPED V10 : massif alpin de l'horizon, sculpté dans Blender 5.3 (remplace les anneaux de montagnes flous de la v9).

  blender --background --factory-startup --python build_massif.py [-- dossier_apercus]

Deux couronnes autour du skieur :
  massif_near : rayon 1250 -> 2300 m, sommets jusqu'à ~600 m ;
  massif_far  : rayon 2300 -> 3500 m, grands sommets jusqu'à ~1100 m (la caméra voit à 3 800 m).
Relief : sommets nommés (pyramides, aiguilles, arêtes) + bruit « ridged » à domaine déformé = arêtes vives, vallons et couloirs.
Couleurs de sommets (cuites dans le maillage) :
  - forêt sombre et enneigée sous la limite des arbres (limite irrégulière, bien visible),
  - prairies enneigées au-dessus,
  - parois rocheuses stratifiées sur les pentes raides, couloirs de neige,
  - crêtes et glaciers enneigés tout en haut.
Sortie (../assets_v10) : massif_pack.glb. Repère : x = travers, y = devant (= -z dans le jeu), z = hauteur ; sol à z = -180.
"""
import bpy, bmesh, math, os, sys, random
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
PI = math.pi
FLOOR = -180.0
SHEAR = 0.20          # le sol du massif descend avec la pente : -0,2 m par mètre vers l'avant (le skieur descend, le massif d'en face reste au-dessus de lui)


def n2(x, y, seed=0.0):
    return noise.noise(Vector((x, y, seed * 7.3 + 0.41)))


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def ridged(x, y, seed, octaves=6, lac=2.07, gain=0.52):
    """Bruit « arêtes » : 1 sur les crêtes, 0 au fond des vallées."""
    a, f, s, w, norm = 1.0, 1.0, 0.0, 1.0, 0.0
    for i in range(octaves):
        v = 1.0 - abs(n2(x * f, y * f, seed + i * 1.7))
        v *= v
        s += v * a * w
        norm += a
        w = min(1.0, v * 1.8)                      # les détails fins se concentrent sur les arêtes déjà hautes
        a *= gain
        f *= lac
    return s / norm


def fbm(x, y, seed, octaves=4):
    a, f, s, norm = 1.0, 1.0, 0.0, 0.0
    for i in range(octaves):
        s += a * n2(x * f, y * f, seed + i * 3.1)
        norm += a
        a *= 0.5
        f *= 2.03
    return s / norm


# Sommets remarquables : (azimut depuis l'avant (+y) en degrés, distance, hauteur, rayon de base, finesse)
PEAKS = [
    (-52, 1900, 1180, 520, 0.8), (-18, 2250, 1420, 600, 1.0), (14, 2050, 1280, 480, 0.55), (46, 2400, 1380, 640, 0.9),
    (82, 1750, 1050, 520, 0.7), (-88, 1850, 980, 480, 0.8), (120, 2300, 1160, 600, 0.9), (-124, 2200, 1100, 560, 0.8),
    (2, 1120, 560, 340, 0.6), (-34, 1200, 640, 380, 0.7), (38, 1320, 700, 400, 0.65), (-72, 1020, 520, 330, 0.7),
    (68, 1100, 600, 360, 0.7), (180, 2000, 900, 560, 0.8), (-160, 1500, 640, 420, 0.7), (150, 1400, 600, 400, 0.7),
]


def peak_sum(x, y):
    h = 0.0
    for az, dist, ht, rad, sharp in PEAKS:
        dist, ht, rad = dist * 1.55, ht * 0.74, rad * 1.45
        a = math.radians(az)
        px, py = math.sin(a) * dist, math.cos(a) * dist
        d = math.hypot(x - px, y - py) / rad
        if d > 2.4:
            continue
        # profil de pyramide à faces plates : (1 - d)^p avec p < 1 donne des flancs raides et une pointe fine
        base = max(0.0, 1.0 - d) ** (0.78 + 0.45 * (1 - sharp))
        # faces et arêtes : le bruit « ridged » creuse des couloirs sur les flancs
        rid = ridged((x - px) * 0.0026 + az, (y - py) * 0.0026, az * 0.13, 5)
        h += ht * base * (0.52 + 0.58 * rid)
    return h


def height(x, y, r0, r1, amp):
    r = math.hypot(x, y)
    t = (r - r0) / (r1 - r0)
    env = math.sin(PI * min(1.0, max(0.0, t))) ** 0.55 if 0 <= t <= 1 else 0.0
    wx = x + 260 * n2(x * 0.0006, y * 0.0006, 3.0)
    wy = y + 260 * n2(x * 0.0006 + 40, y * 0.0006, 4.0)
    rid = ridged(wx * 0.0011, wy * 0.0011, 1.0, 6)
    broad = 0.5 + 0.5 * fbm(x * 0.00055, y * 0.00055, 9.0, 3)
    h = amp * env * (0.10 + 0.78 * rid * rid) * (0.45 + 0.75 * broad)
    h += peak_sum(x, y) * env
    return FLOOR + h - SHEAR * y


def colour(x, y, h, nz, seed):
    e = h - FLOOR + SHEAR * y            # altitude réelle au-dessus du fond de vallée (le cisaillement n'entre pas dans les couleurs)
    tree = 250 + 90 * fbm(x * 0.0012, y * 0.0012, 21.0, 3)             # limite des arbres irrégulière
    snowl = 520 + 120 * fbm(x * 0.0009, y * 0.0009, 22.0, 3)
    slope = 1.0 - nz
    mott = fbm(x * 0.006, y * 0.006, 23.0, 3) * 0.5 + 0.5
    fine = fbm(x * 0.03, y * 0.03, 24.0, 2) * 0.5 + 0.5
    snow = (0.93, 0.96, 1.0)
    forest = (0.045 + 0.03 * mott, 0.095 + 0.04 * mott, 0.06 + 0.02 * mott)
    # strates et teinte chaude de la roche
    band = 0.5 + 0.5 * math.sin(e * 0.045 + 3.0 * fbm(x * 0.002, y * 0.002, 25.0, 2))
    rock = (0.20 + 0.06 * band + 0.04 * fine, 0.185 + 0.055 * band + 0.035 * fine, 0.175 + 0.05 * band + 0.03 * fine)
    # neige : plus on monte, plus la neige tient sur des pentes raides
    stick = smooth((e - 120) / 260) * 0.45 + smooth((e - snowl) / 220) * 0.55
    rock_k = smooth((slope - (0.40 + 0.30 * stick)) / 0.20) * (0.35 + 0.65 * smooth((e - tree + 90) / 160))   # peu de falaises sous la limite des arbres
    c = list(snow)
    # sous la limite des arbres : forêt (très enneigée), sur les pentes douces
    f_k = smooth((tree - e) / 45) * smooth((0.80 - slope) / 0.26)
    f_k *= 0.78 + 0.22 * mott
    for i in range(3):
        c[i] = snow[i] * (1 - f_k * 0.95) + forest[i] * f_k * 0.95
    # un peu de neige sur les arbres : taches claires
    for i in range(3):
        c[i] = c[i] * (1 - f_k * 0.20 * (1 - fine)) + snow[i] * f_k * 0.20 * (1 - fine)
    # roche des parois
    for i in range(3):
        c[i] = c[i] * (1 - rock_k) + rock[i] * rock_k
    # couloirs de neige au milieu des parois
    ck = smooth((fbm(x * 0.012 + 7, y * 0.012, 26.0, 2) - 0.12) / 0.2) * rock_k * 0.55
    for i in range(3):
        c[i] = c[i] * (1 - ck) + snow[i] * ck
    # légère teinte bleutée de l'air au loin (cuite dans la couleur ; pas de brouillard sur cette matière)
    dist = math.hypot(x, y)
    air = smooth((dist - 1500) / 3000) * 0.12
    haze = (0.62, 0.74, 0.92)
    return tuple(c[i] * (1 - air) + haze[i] * air for i in range(3))


def build(name, r0, r1, amp, n_ang, n_rad):
    bm = bmesh.new()
    col_layer = bm.verts.layers.float_color.new('Col')
    ring = []
    for j in range(n_rad + 1):
        u = j / n_rad
        r = r0 + (r1 - r0) * (u ** 1.25)                       # plus dense près du skieur
        row = []
        for i in range(n_ang):
            a = 2 * PI * i / n_ang
            x, y = math.sin(a) * r, math.cos(a) * r
            row.append(bm.verts.new((x, y, height(x, y, r0, r1, amp))))
        ring.append(row)
    for j in range(n_rad):
        for i in range(n_ang):
            i2 = (i + 1) % n_ang
            f = bm.faces.new((ring[j][i], ring[j + 1][i], ring[j + 1][i2], ring[j][i2]))
            f.smooth = True
    bm.normal_update()
    for row in ring:
        for v in row:
            nz = max(0.0, v.normal.z)
            c = colour(v.co.x, v.co.y, v.co.z, nz, 0.0)
            v[col_layer] = (c[0], c[1], c[2], 1.0)
    me = bpy.data.meshes.new(name + '_Mesh')
    bm.to_mesh(me)
    nv, nf = len(bm.verts), len(bm.faces)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    mat = bpy.data.materials.get('MassifVC')
    if mat is None:
        mat = bpy.data.materials.new('MassifVC')
        mat.use_nodes = True
        b = mat.node_tree.nodes.get('Principled BSDF')
        att = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        mat.node_tree.links.new(att.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.95
    me.materials.append(mat)
    print('MASSIF %-12s %d sommets, %d faces, hauteur max %.0f m' % (name, nv, nf, max(v.co.z for v in me.vertices) - FLOOR))
    return ob


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    build('massif_near', 1250, 2300, 560, 1000, 56)
    build('massif_far', 2300, 3500, 1150, 1200, 64)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'massif_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_materials='EXPORT')
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'massif_pack.blend'))
    if PREVIEW:
        for o in bpy.data.objects:
            o.location.z = 0
        blh.preview(os.path.join(PREVIEW, 'massif_a.png'), (0, 1700, 250), (0, -150, 130), size=(1800, 700), lens=26, ground=False, color='VERTEX')
        blh.preview(os.path.join(PREVIEW, 'massif_b.png'), (-600, 1400, 200), (300, 400, 140), size=(1800, 700), lens=24, ground=False, color='VERTEX')


main()
