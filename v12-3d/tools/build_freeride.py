"""STOMPED V9 : barres rocheuses du Freeride, sculptées dans Blender 5.3 (grilles de hauteurs, même format que la v6).

  blender --background --factory-startup --python build_freeride.py [-- dossier_apercus]

Deux familles :
  - band_*  : « barre rocheuse » en bloc : une rampe de neige monte sur un replat, puis une vraie falaise stratifiée
              (terrasses, arêtes irrégulières) tombe sur un éboulis. Certaines barres ont des COULOIRS (couloirs
              skiables à la descente plus basse) entre des pans de falaise hauts ;
  - fin_*   : crêtes / arêtes rocheuses allongées dans le sens de la pente, aux flancs quasi verticaux : on les contourne.
Les flancs raides sont des murs : en rouler dedans = chute (voir index.html). Un pop au bord = « Cliff Drop ».

Sorties (../assets_v10) : freeride_pack.glb + freeride_meta.json (grille H : hauteur au-dessus de la pente de base).
Repère du module : x = travers, y = distance le long de la pente (début à 0), z = hauteur.
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector, noise

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
STEP = 0.35


def n2(x, y, seed=0.0):
    return noise.noise(Vector((x, y, seed * 7.31 + 0.37)))


def fbm(x, y, seed=0.0, octaves=4):
    a, f, s, norm = 1.0, 1.0, 0.0, 0.0
    for i in range(octaves):
        s += a * n2(x * f, y * f, seed + i * 3.1)
        norm += a
        a *= 0.5
        f *= 2.03
    return s / norm


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def terrace(u, k, tread=0.55):
    """u de 0 à 1 -> marches : une partie plate (le replat) puis une contremarche raide."""
    v = u * k
    i = math.floor(v)
    f = v - i
    f = smooth((f - tread) / (1.0 - tread))
    return min(1.0, (i + f) / k)


SPECS = [
    dict(id='cliff_band_s', kind='band', W=14.0, D=3.8, Lr=9.0, bench=2.4, side=2.4, chutes=[], seed=1.0),
    dict(id='cliff_band_m', kind='band', W=22.0, D=6.6, Lr=15.0, bench=3.2, side=3.0, chutes=[(-5.0, 3.4, 1.5)], seed=2.0),
    dict(id='cliff_band_l', kind='band', W=32.0, D=9.8, Lr=22.0, bench=3.6, side=3.4, chutes=[(-8.5, 4.6, 1.8), (9.0, 3.8, 2.2)], seed=3.0),
    dict(id='cliff_band_xl', kind='band', W=44.0, D=13.5, Lr=31.0, bench=4.2, side=3.8, chutes=[(-13.0, 5.0, 2.0), (2.0, 4.0, 2.4), (14.5, 5.4, 1.6)], seed=4.0),
    dict(id='cliff_ledge', kind='band', W=36.0, D=4.6, Lr=10.0, bench=2.0, side=2.8, chutes=[(10.0, 5.0, 1.0)], seed=5.0),
    dict(id='cliff_fin_a', kind='fin', w=5.6, Lf=22.0, Hm=3.4, seed=6.0),
    dict(id='cliff_fin_b', kind='fin', w=7.6, Lf=32.0, Hm=5.2, seed=7.0),
    dict(id='cliff_fin_c', kind='fin', w=4.2, Lf=15.0, Hm=2.7, seed=8.0),
]


def band_profile(sp, x):
    """Hauteur du sommet de la barre au travers (murs latéraux + couloirs)."""
    t = smooth((sp['W'] / 2 - abs(x)) / sp['side'])
    D = sp['D'] * t
    for (xc, w, Dc) in sp['chutes']:
        c = 1.0 - smooth((abs(x - xc) - w / 2) / 2.6)
        D = D * (1 - c) + min(D, Dc * t) * c
    return D * (1.0 + 0.10 * fbm(x * 0.16, 3.3, sp['seed']))


def band_lip(sp, x, D):
    j = 1.2 * fbm(x * 0.45, 9.1, sp['seed'] + 1)
    return sp['Lr'] + sp['bench'] * (1.0 + 0.45 * fbm(x * 0.2, 7.7, sp['seed'])) + j


def band_H(sp, x, s):
    if s <= 0:
        return 0.0
    D = band_profile(sp, x)
    if D < 0.02:
        return 0.0
    sLip = band_lip(sp, x, D)
    face = max(0.8, D * 0.15)
    if s <= sp['Lr']:
        h = D * smooth(s / sp['Lr'])
    elif s <= sLip:
        h = D
    elif s <= sLip + face:
        blk = n2(math.floor(x / 1.2), 3.3, sp['seed']) * 0.5            # blocs verticaux : l'arête n'est pas lisse
        v = min(1.0, max(0.0, (s - sLip - blk) / face))
        k = max(1, round(D / 1.9))
        h = D * (1.0 - terrace(v, k)) - 0.12 * math.sin(v * math.pi) * D * 0.1
    else:
        d = s - sLip - face
        h = 0.20 * D * math.exp(-d / 2.3)
        h *= smooth((sp['L'] - s) / 2.0)
    # petits blocs rocheux et rugosité sur le replat et la falaise
    rough = 0.28 * fbm(x * 0.55, s * 0.55, sp['seed'] + 2) + 0.10 * n2(x * 2.1, s * 2.1, sp['seed'] + 4)
    if s > sp['Lr'] * 0.6:
        h += rough * min(1.0, h / 1.2)
    if sLip - 0.5 < s < sLip + face + 1.5 and h > 0.3:        # fissures et aspérités de la paroi
        h += 0.42 * (1.0 - abs(n2(x * 1.35, s * 1.15, sp['seed'] + 3))) * min(1.0, h / 1.5) - 0.2
    return max(0.0, h)


def fin_H(sp, x, s):
    if s <= 0 or s >= sp['Lf']:
        return 0.0
    wander = 1.7 * fbm(s * 0.07, 1.1, sp['seed'])
    ax = abs(x + wander)
    a = 1.0 - smooth((ax - sp['w'] / 2) / 1.0)
    b = smooth(s / 2.6) * smooth((sp['Lf'] - s) / 2.6)
    arch = 0.72 + 0.28 * math.sin(math.pi * min(1.0, s / sp['Lf']))
    h = sp['Hm'] * a * b * arch * (0.88 + 0.22 * fbm(x * 0.35, s * 0.28, sp['seed'] + 2))
    h += 0.22 * fbm(x * 0.9, s * 0.8, sp['seed'] + 5) * min(1.0, h)
    h += 0.40 * (1.0 - abs(n2(x * 1.2, s * 1.0, sp['seed'] + 3))) * min(1.0, h / 1.2) - 0.2 * min(1.0, h)
    return max(0.0, h)


def rock_snow_colour(gx, gs, h, x, s, seed):
    nz = 1.0 / math.sqrt(1.0 + gx * gx + gs * gs)
    rock = smooth((0.80 - nz) / 0.22)                      # raide = roche nue
    band = 0.5 + 0.5 * math.sin(h * 2.3 + 1.7 * fbm(x * 0.3, s * 0.3, seed + 6))   # strates
    grain = fbm(x * 1.4, s * 1.4, seed + 8)
    warm = 0.5 + 0.5 * fbm(x * 0.12, s * 0.12, seed + 9)
    base = 0.17 + 0.09 * band + 0.04 * grain
    rr, gg, bb = base * (1.05 + 0.12 * warm), base * (0.98 + 0.03 * warm), base * (0.93 - 0.08 * warm)
    if h > 0.4 and rock > 0.25 and fbm(x * 0.5, s * 0.5, seed + 11) > 0.30:
        rr, gg, bb = base * 0.72, base * 0.80, base * 0.62       # un peu de lichen sombre
    snow = (0.93, 0.965, 1.0)
    # la neige s'accroche sur le plat et sur les replats ; la roche seule sur les parois
    k = rock * (0.95 if nz < 0.75 else 0.8)
    return (snow[0] * (1 - k) + rr * k, snow[1] * (1 - k) + gg * k, snow[2] * (1 - k) + bb * k)


def build(sp):
    if sp['kind'] == 'band':
        sp['L'] = sp['Lr'] + sp['bench'] * 1.5 + max(0.8, sp['D'] * 0.15) + 8.0
        xmax = sp['W'] / 2 + 1.0
        H_of = lambda x, s: band_H(sp, x, s)
        sMax = sp['L']
        lip_mean = sp['Lr'] + sp['bench']
        drop = sp['D']
    else:
        xmax = sp['w'] / 2 + 5.0
        H_of = lambda x, s: fin_H(sp, x, s)
        sMax = sp['Lf']
        lip_mean = sp['Lf'] * 0.5
        drop = sp['Hm']
    nx = int(math.ceil(2 * xmax / STEP)) + 1
    ns = int(math.ceil(sMax / STEP)) + 1
    xs = [-xmax + 2 * xmax * i / (nx - 1) for i in range(nx)]
    ss = [sMax * j / (ns - 1) for j in range(ns)]
    H = [[H_of(x, s) for x in xs] for s in ss]

    bm = bmesh.new()
    col_layer = bm.verts.layers.float_color.new('Col')
    uv_layer = bm.loops.layers.uv.new('UVMap')
    cache = {}

    def grad(i, j):
        i0, i1 = max(0, i - 1), min(nx - 1, i + 1)
        j0, j1 = max(0, j - 1), min(ns - 1, j + 1)
        return (H[j][i1] - H[j][i0]) / (xs[i1] - xs[i0]), (H[j1][i] - H[j0][i]) / (ss[j1] - ss[j0])

    def vert(i, j):
        v = cache.get((i, j))
        if v is None:
            h = H[j][i]
            gx, gs = grad(i, j)
            v = bm.verts.new((xs[i], ss[j], h if h > 0.002 else -0.09))
            c = rock_snow_colour(gx, gs, h, xs[i], ss[j], sp['seed'])
            v[col_layer] = (c[0], c[1], c[2], 1.0)
            cache[(i, j)] = v
        return v

    for j in range(ns - 1):
        for i in range(nx - 1):
            if max(H[j][i], H[j][i + 1], H[j + 1][i], H[j + 1][i + 1]) <= 0.002:
                continue
            f = bm.faces.new((vert(i, j), vert(i + 1, j), vert(i + 1, j + 1), vert(i, j + 1)))
            f.smooth = True
            for lp in f.loops:
                lp[uv_layer].uv = (lp.vert.co.x * 0.3, lp.vert.co.y * 0.3)
    bm.normal_update()
    bm.edges.ensure_lookup_table()
    for e in bm.edges:
        if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(48):
            e.smooth = False
    me = bpy.data.meshes.new(sp['id'] + '_Mesh')
    bm.to_mesh(me)
    nf = len(bm.faces)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    ob = bpy.data.objects.new(sp['id'], me)
    bpy.context.collection.objects.link(ob)
    mat = bpy.data.materials.get('RockSnow')
    if mat is None:
        mat = bpy.data.materials.new('RockSnow')
        mat.use_nodes = True
        nt = mat.node_tree
        b = nt.nodes.get('Principled BSDF')
        att = nt.nodes.new('ShaderNodeVertexColor')
        att.layer_name = 'Col'
        nt.links.new(att.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = 0.88
    me.materials.append(mat)
    meta = dict(
        id=sp['id'], fin=(sp['kind'] == 'fin'), xMin=-xmax, xMax=xmax, sMin=0.0, sMax=sMax, sLip=lip_mean,
        dropH=round(drop, 2), nx=nx, ns=ns, H=[round(h, 3) for row in H for h in row],
        chutes=[list(c) for c in sp.get('chutes', [])],
    )
    print('FREERIDE %-14s %dx%d faces=%d drop=%.1f' % (sp['id'], nx, ns, nf, drop))
    return ob, meta


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    metas, objs = {}, []
    for sp in SPECS:
        ob, meta = build(dict(sp))
        metas[meta['id']] = meta
        objs.append(ob)
    with open(os.path.join(OUT, 'freeride_meta.json'), 'w', encoding='utf-8') as fh:
        json.dump(metas, fh, separators=(',', ':'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'freeride_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_texcoords=True, export_materials='EXPORT')
    x = 0.0
    for ob in objs:
        m = metas[ob.name]
        ob.location.x = x + m['xMax']
        x += 2 * m['xMax'] + 8
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'freeride_pack.blend'))
    if PREVIEW:
        blh.preview(os.path.join(PREVIEW, 'freeride_a.png'), (60, 20, 3), (60, -55, 40), size=(1600, 800), lens=35, ground=False, color='VERTEX')
        blh.preview(os.path.join(PREVIEW, 'freeride_b.png'), (28, 25, 4), (-8, -35, 14), size=(1600, 800), lens=40, ground=False)


main()
