"""STOMPED V10 (phase 4) : voitures de la map Steep, modélisées sous Blender 5.3.

  blender --background --factory-startup --python build_cars.py [-- dossier_apercus]

5 véhicules : berline, compacte, SUV, fourgon, pick-up. Chaque carrosserie est un « loft » : une série de sections (de l'arrière à l'avant)
dont la forme suit un profil latéral (capot, pare-brise, toit, lunette, malle) ; arches de roues creusées dans la caisse ; habitacle vitré
séparé (verre sombre) avec montants et toit peints ; roues (pneu à flanc rond, jante à 5 branches, disque de frein), phares, feux arrière,
calandre, pare-chocs, rétroviseurs, poignées, plaque, échappement. Matières : peinture (blanche : le jeu la teinte), verre, plastique, chrome, pneu, jante, feux.
Repère : x = droite, y = avant, z = haut ; origine au sol, au centre. Sortie (../assets_v10) : cars_pack.glb, cars_meta.json.
"""
import bpy, bmesh, math, os, sys, json
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
PI = math.pi


def smooth(t):
    t = min(1.0, max(0.0, t))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


def interp(pts, u):
    """Interpolation lissée d'une liste de points (u, valeur) triés."""
    if u <= pts[0][0]:
        return pts[0][1]
    for i in range(len(pts) - 1):
        a, b = pts[i], pts[i + 1]
        if u <= b[0]:
            return lerp(a[1], b[1], smooth((u - a[0]) / (b[0] - a[0])))
    return pts[-1][1]


MATS = {}


def mat(name, hexa, rough=0.5, metal=0.0, emit=None, emit_strength=0.0):
    if name not in MATS:
        MATS[name] = blh.make_material(name, hexa, rough, metal, emit=emit, emit_strength=emit_strength)
    return MATS[name]


def init_mats():
    mat('CarPaint', '#f4f4f4', 0.28, 0.35)             # peinture : le jeu la teinte
    mat('CarGlass', '#0b1118', 0.04, 0.85)
    mat('CarPlastic', '#16181c', 0.62, 0.0)
    mat('CarChrome', '#c8ccd2', 0.18, 1.0)
    mat('CarTire', '#0d0d0f', 0.88, 0.0)
    mat('CarRim', '#b9bec6', 0.24, 1.0)
    mat('CarUnder', '#060607', 0.95, 0.0)
    mat('CarHead', '#fff6dd', 0.15, 0.0, emit='#fff1c9', emit_strength=0.9)
    mat('CarTail', '#a30c12', 0.25, 0.0, emit='#ff1a22', emit_strength=0.45)
    mat('CarPlate', '#e9e9e2', 0.5, 0.0)
    mat('CarAmber', '#e08a10', 0.3, 0.0, emit='#ff9a10', emit_strength=0.2)


class Car:
    def __init__(self, name):
        self.name = name
        self.bms = {}

    def bm(self, m):
        if m not in self.bms:
            self.bms[m] = bmesh.new()
        return self.bms[m]

    def box(self, m, c, s, rot=(0, 0, 0), bevel=0.0):
        bm = self.bm(m)
        before = set(bm.verts)
        bmesh.ops.create_cube(bm, size=1.0)
        new = [v for v in bm.verts if v not in before]
        for v in new:
            v.co.x *= s[0]; v.co.y *= s[1]; v.co.z *= s[2]
        if bevel > 0:
            edges = list({e for v in new for e in v.link_edges})
            bmesh.ops.bevel(bm, geom=edges, offset=min(bevel, min(s) * 0.45), segments=2, affect='EDGES')
            new = [v for v in bm.verts if v not in before]
        mx = Matrix.Translation(Vector(c)) @ Matrix.Rotation(rot[2], 4, 'Z') @ Matrix.Rotation(rot[1], 4, 'Y') @ Matrix.Rotation(rot[0], 4, 'X')
        bmesh.ops.transform(bm, matrix=mx, verts=new)

    def cylx(self, m, c, r, length, seg=20, r2=None):
        bm = self.bm(m)
        before = set(bm.verts)
        bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=seg, radius1=r, radius2=(r if r2 is None else r2), depth=length)
        new = [v for v in bm.verts if v not in before]
        mx = Matrix.Translation(Vector(c)) @ Matrix.Rotation(PI / 2, 4, 'Y')
        bmesh.ops.transform(bm, matrix=mx, verts=new)

    def revolve_x(self, m, c, prof, seg=28, caps=True):
        """Solide de révolution autour de l'axe X : prof = liste de (x, rayon), de gauche à droite."""
        bm = self.bm(m)
        rings = []
        for x, r in prof:
            rings.append([bm.verts.new((c[0] + x, c[1] + math.cos(2 * PI * k / seg) * r, c[2] + math.sin(2 * PI * k / seg) * r)) for k in range(seg)])
        for i in range(len(rings) - 1):
            for k in range(seg):
                k2 = (k + 1) % seg
                try:
                    f = bm.faces.new((rings[i][k], rings[i][k2], rings[i + 1][k2], rings[i + 1][k]))
                    f.smooth = True
                except ValueError:
                    pass
        for ring in ((rings[0], rings[-1]) if caps else ()):
            try:
                bm.faces.new(ring)
            except ValueError:
                pass

    def loft(self, rings, mats_of, close_ends=True):
        """rings : liste (stations) de listes de points (même nombre) ; mats_of(i, k) -> nom de matière du quadrilatère (i, k)."""
        n = len(rings[0])
        vs = [[None] * n for _ in rings]
        for i, ring in enumerate(rings):
            for k, p in enumerate(ring):
                vs[i][k] = None
        made = {}
        for i in range(len(rings) - 1):
            for k in range(n):
                k2 = (k + 1) % n
                m = mats_of(i, k)
                if m is None:
                    continue
                bm = self.bm(m)
                key = lambda ii, kk: (m, ii, kk)
                quad = []
                for (ii, kk) in ((i, k), (i, k2), (i + 1, k2), (i + 1, k)):
                    kv = key(ii, kk)
                    if kv not in made:
                        made[kv] = bm.verts.new(rings[ii][kk])
                    quad.append(made[kv])
                try:
                    f = bm.faces.new(quad)
                    f.smooth = True
                except ValueError:
                    pass
        return made

    def build(self, root_col):
        root = bpy.data.objects.new('car_' + self.name, None)
        root_col.objects.link(root)
        for mname, bm in self.bms.items():
            bmesh.ops.translate(bm, vec=(0, -getattr(self, 'shift', 0.0), 0), verts=bm.verts)      # origine = centre de la voiture
            bm.normal_update()
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            bm.edges.ensure_lookup_table()
            for e in bm.edges:
                if len(e.link_faces) == 2 and e.calc_face_angle(0) > math.radians(42):
                    e.smooth = False
            me = bpy.data.meshes.new(self.name + '_' + mname)
            bm.to_mesh(me)
            bm.free()
            me.materials.append(MATS[mname])
            ob = bpy.data.objects.new('car_%s__%s' % (self.name, mname), me)
            ob.parent = root
            root_col.objects.link(ob)
        self.bms = {}
        return root


# ---------------------------------------------------------------------------------------------------------------------
# Définition d'un modèle : toutes les cotes en mètres. y est compté depuis l'arrière (u = 0) jusqu'à l'avant (u = 1).
# ---------------------------------------------------------------------------------------------------------------------
MODELS = {
    'sedan': dict(L=4.78, W=1.86, wb=2.86, track=1.58, R=0.335, tw=0.225, zb=0.17,
                  belt=[(0, 0.93), (0.12, 0.98), (0.30, 0.95), (0.62, 0.90), (0.84, 0.83), (1, 0.70)],
                  roof=1.44, ws=(0.60, 0.77), rg=(0.20, 0.34), cabW=0.84, roofW=0.60,
                  bumpF=0.42, bumpR=0.40, hood='sedan', fr=0.86, kind='car'),
    'hatch': dict(L=4.08, W=1.79, wb=2.55, track=1.52, R=0.31, tw=0.2, zb=0.18,
                  belt=[(0, 0.96), (0.15, 1.00), (0.35, 0.95), (0.70, 0.88), (0.88, 0.80), (1, 0.66)],
                  roof=1.47, ws=(0.62, 0.78), rg=(0.06, 0.20), cabW=0.86, roofW=0.64,
                  bumpF=0.40, bumpR=0.42, hood='hatch', fr=0.84, kind='car'),
    'suv': dict(L=4.82, W=1.95, wb=2.90, track=1.66, R=0.385, tw=0.255, zb=0.26,
                belt=[(0, 1.18), (0.10, 1.22), (0.32, 1.18), (0.66, 1.10), (0.86, 1.02), (1, 0.90)],
                roof=1.78, ws=(0.60, 0.74), rg=(0.04, 0.16), cabW=0.86, roofW=0.74,
                bumpF=0.52, bumpR=0.50, hood='suv', fr=0.86, kind='car'),
    'van': dict(L=5.40, W=2.02, wb=3.40, track=1.74, R=0.36, tw=0.235, zb=0.24,
                belt=[(0, 1.30), (0.10, 1.32), (0.55, 1.28), (0.80, 1.14), (1, 0.86)],
                roof=2.42, ws=(0.78, 0.90), rg=(0.0, 0.03), cabW=0.92, roofW=0.84,
                bumpF=0.48, bumpR=0.46, hood='van', fr=0.84, kind='van'),
    'pickup': dict(L=5.35, W=2.02, wb=3.25, track=1.74, R=0.40, tw=0.27, zb=0.28,
                   belt=[(0, 1.10), (0.28, 1.10), (0.40, 1.16), (0.64, 1.14), (0.84, 1.04), (1, 0.92)],
                   roof=1.88, ws=(0.60, 0.74), rg=(0.40, 0.44), cabW=0.86, roofW=0.72,
                   bumpF=0.52, bumpR=0.54, hood='pickup', fr=0.86, kind='pickup'),
}


def arch_z(P, y):
    """Hauteur du haut de l'arche de roue à la position y (depuis l'arrière), ou 0 hors d'une roue."""
    best = 0.0
    for yw in (P['wb_r'], P['wb_f']):
        d = abs(y - yw)
        r = P['R'] + 0.055
        if d < r:
            best = max(best, P['R'] + math.sqrt(r * r - d * d) - 0.0)
    return best


def build_car(name, P):
    C = Car(name)
    L, W, zb, R = P['L'], P['W'], P['zb'], P['R']
    overhang_r = (L - P['wb']) * 0.40
    P['wb_r'] = overhang_r
    P['wb_f'] = overhang_r + P['wb']
    C.shift = L / 2 - overhang_r
    hw = W / 2
    N = 70
    belt = P['belt']
    # --- caisse (sous la ligne de ceinture) ---------------------------------------------------------------
    rings = []
    ys = []
    for i in range(N + 1):
        u = i / N
        # plus de sections près des roues et aux extrémités
        y = u * L
        ys.append(y)
        e = abs(2 * u - 1)
        corner = 0.90
        wscale = 1.0 if e < corner else math.sqrt(max(0.0, 1 - ((e - corner) / (1 - corner)) ** 2))
        wscale = max(wscale, 0.38 if (i in (0, N)) else 0.0)
        hwS = hw * (0.58 + 0.42 * wscale) if e >= corner else hw
        zbot = zb + (P['bumpF'] - zb) * smooth((u - 0.90) / 0.10) + (P['bumpR'] - zb) * smooth((0.10 - u) / 0.10)
        zbot = max(zb, zbot * 0.5 + zb * 0.5) if False else zbot
        zbelt = interp(belt, u)
        za = arch_z(P, y)
        # ligne basse du flanc : relevée par l'arche
        zlow = max(zbot + 0.07, za)
        crown = 0.035
        zs1 = lerp(zlow, zbelt, 0.30)
        zs2 = lerp(zlow, zbelt, 0.72)
        tuck = 0.045 * smooth((u - 0.5) / 0.5)
        ring_r = [
            (0.0, zbot),
            (hwS * 0.62, zbot),
            (hwS * 0.80, zbot + 0.02),
            (hwS * 0.94, zlow),
            (hwS * 1.00, zs1),
            (hwS * 1.01, zs2),
            (hwS * 0.975, zbelt - 0.02),
            (hwS * 0.90, zbelt + crown * 0.5),
            (hwS * 0.55, zbelt + crown * 0.95),
            (0.0, zbelt + crown),
        ]
        ring = [Vector((x, y - overhang_r + 0.0, z)) for (x, z) in ring_r]
        # moitié gauche (symétrique) : de l'avant du dessus vers le bas
        left = [Vector((-x, y - overhang_r + 0.0, z)) for (x, z) in reversed(ring_r[1:-1])]
        rings.append(ring + left)
        if i == 0:
            nR = len(ring_r)
    n = len(rings[0])
    # indices : 0 = centre dessous ; 1..nR-2 = flanc droit ; nR-1 = centre dessus ; ensuite flanc gauche
    # on reconstruit un anneau fermé : dessous-centre -> droite montante -> dessus-centre -> gauche descendante
    def mats_body(i, k):
        k2 = (k + 1) % n
        # sous la caisse
        if k in (0, n - 1) or k2 in (0, n - 1) and False:
            return 'CarUnder'
        right_low = (k <= 1) or (k >= n - 2)
        if right_low:
            return 'CarUnder'
        # arche : on peint en noir la partie interne relevée
        y = ys[i] + 0.0
        if arch_z(P, y) > zb + 0.12 and (k in (2, 3, n - 3, n - 4)):
            return 'CarUnder'
        # bas de caisse en plastique (SUV, pick-up, fourgon)
        if P['kind'] != 'car' or name == 'suv':
            if k in (3, n - 4) and i > 3 and i < N - 3:
                return 'CarPlastic'
        return 'CarPaint'
    C.loft(rings, mats_body)
    # bouchons avant/arrière (faces planes)
    for idx in (0, N):
        bm = C.bm('CarPlastic' if idx == N else 'CarPaint')
        vs = [bm.verts.new(p) for p in rings[idx]]
        try:
            f = bm.faces.new(vs if idx == N else list(reversed(vs)))
            f.smooth = False
        except ValueError:
            pass

    # --- habitacle vitré ------------------------------------------------------------------------------------
    ws0, ws1 = P['ws']
    rg0, rg1 = P['rg']
    # u (depuis l'arrière) : lunette de rg0 (haut) à rg1 (base), pare-brise de ws0 (base) à ws1... on lit « ws » comme (début du toit, base du pare-brise)
    u_roof_f, u_ws_base = P['ws']
    u_rg_base, u_roof_r = P['rg']
    # définition : base lunette = rg[0], haut lunette = rg[1], haut pare-brise = ws[0], base pare-brise = ws[1]
    u_rb, u_rt = rg0, rg1
    u_ft, u_fb = ws0, ws1
    roofz = P['roof']
    cab_stations = 44
    grings = []
    gu = []
    for i in range(cab_stations + 1):
        t = i / cab_stations
        u = lerp(u_rb, u_fb, t)
        # hauteur de l'habitacle au-dessus de la ceinture : lunette inclinée, toit plat, pare-brise incliné
        if u < u_rt:
            h = smooth((u - u_rb) / max(1e-4, u_rt - u_rb))
        elif u > u_ft:
            h = smooth((u_fb - u) / max(1e-4, u_fb - u_ft))
        else:
            h = 1.0
        if P['kind'] == 'van':
            h = smooth(h * 1.0)
        zbelt = interp(belt, u)
        zr = zbelt + (roofz - zbelt) * h
        wB = hw * P['cabW']
        wT = hw * P['roofW']
        y = u * L - overhang_r
        hh = zr - zbelt
        crown = 0.025 * h
        ring_r = [
            (wB, zbelt + 0.01),
            (lerp(wB, wT, 0.40), zbelt + hh * 0.42),
            (lerp(wB, wT, 0.82), zbelt + hh * 0.88),
            (wT * 0.94, zr - 0.012),
            (wT * 0.62, zr + crown),
            (0.0, zr + crown * 1.2),
        ]
        ring = [Vector((x, y, z)) for (x, z) in ring_r]
        left = [Vector((-x, y, z)) for (x, z) in reversed(ring_r[:-1])]
        # anneau fermé : centre-dessus-droit... on part du bas droit, on monte, on passe le toit, on redescend à gauche, puis on ferme par le bas
        grings.append(ring + left)
    gn = len(grings[0])
    mid = len(ring_r) - 1                      # indice du centre du toit (dans « ring »)

    def mats_glass(i, k):
        k2 = (k + 1) % gn
        t = (i + 0.5) / cab_stations
        u = lerp(u_rb, u_fb, t)
        top = (k >= 3 and k <= gn - 5)         # rangées du toit
        if k == gn - 1:                        # face de fond (fermeture) sous la ligne de ceinture : jamais visible
            return 'CarUnder'
        in_flat = (u >= u_rt + 0.012 and u <= u_ft - 0.012)
        if top and in_flat:
            return 'CarPaint'                   # toit peint
        # montants : B (vertical, au milieu) et C
        if P['kind'] in ('car', 'pickup') and abs(u - lerp(u_rt, u_ft, 0.52)) < 0.014 and not top:
            return 'CarPaint'
        if P['kind'] == 'car' and abs(u - (u_rt + 0.006)) < 0.010 and not top:
            return 'CarPaint'
        if P['kind'] == 'van':
            # fourgon : tôle pleine, vitres seulement à la cabine avant (portières + pare-brise) et une petite vitre latérale
            if u < 0.60 or (0.60 <= u < 0.70 and not top):
                return 'CarPaint'
            if abs(u - 0.75) < 0.012 and not top:
                return 'CarPaint'
        return 'CarGlass'
    C.loft(grings, mats_glass)
    # bouchons de l'habitacle (peints, en retrait)
    for idx in (0, cab_stations):
        bm = C.bm('CarPaint')
        vs = [bm.verts.new(p) for p in grings[idx]]
        try:
            bm.faces.new(vs if idx else list(reversed(vs)))
        except ValueError:
            pass

    # --- éléments : phares, calandre, pare-chocs, feux, plaques, rétroviseurs, poignées ----------------------
    yf = L - overhang_r
    yr = -overhang_r
    zbf = interp(belt, 1.0)
    zbr = interp(belt, 0.0)
    for sx in (-1, 1):
        # phares avant : blocs légèrement saillants sur les angles
        C.box('CarHead', (sx * hw * 0.70, yf - 0.03, zbf - 0.09), (0.34, 0.07, 0.11), bevel=0.02)
        C.box('CarChrome', (sx * hw * 0.70, yf - 0.025, zbf - 0.16), (0.30, 0.05, 0.015))
        # feux arrière
        C.box('CarTail', (sx * hw * 0.74, yr + 0.02, zbr - 0.10), (0.30, 0.06, 0.15), bevel=0.02)
        # clignotants avant
        C.box('CarAmber', (sx * hw * 0.88, yf - 0.025, zbf - 0.20), (0.10, 0.04, 0.05))
        # rétroviseurs
        ym = (u_fb * L - overhang_r) - 0.12
        zm = interp(belt, u_fb) + 0.10
        C.box('CarPaint', (sx * (hw * 1.0 + 0.09), ym, zm), (0.16, 0.10, 0.11), bevel=0.03)
        C.box('CarPlastic', (sx * (hw * 0.97 + 0.02), ym + 0.0, zm - 0.04), (0.10, 0.06, 0.05))
        # poignées de portes
        for uh in (lerp(u_rt, u_ft, 0.30), lerp(u_rt, u_ft, 0.70)):
            C.box('CarChrome', (sx * (hw * 1.005 + 0.004), uh * L - overhang_r, interp(belt, uh) - 0.07), (0.015, 0.14, 0.022))
    # calandre + pare-chocs
    C.box('CarPlastic', (0, yf - 0.03, zbf - 0.20), (hw * 1.0, 0.06, 0.20), bevel=0.02)
    C.box('CarChrome', (0, yf - 0.035, zbf - 0.14), (hw * 0.62, 0.05, 0.012))
    for gz in (-0.19, -0.23, -0.27):
        C.box('CarChrome', (0, yf - 0.04, zbf + gz + 0.0), (hw * 0.50, 0.04, 0.008))         # lames de calandre
    C.box('CarChrome', (0, yf - 0.045, zbf - 0.20), (0.10, 0.05, 0.07), bevel=0.01)          # emblème
    C.box('CarPlastic', (0, yf - 0.02, P['bumpF'] + 0.07), (hw * 1.40, 0.08, 0.13), bevel=0.03)      # lame de pare-chocs
    C.box('CarPlastic', (0, yr + 0.02, P['bumpR'] + 0.08), (hw * 1.50, 0.07, 0.13), bevel=0.03)
    C.box('CarPlate', (0, yf - 0.065, P['bumpF'] + 0.22), (0.52, 0.015, 0.11))
    C.box('CarPlate', (0, yr + 0.04, zbr - 0.25), (0.52, 0.015, 0.11))
    C.cylx('CarChrome', (hw * 0.42, yr - 0.03, P['bumpR'] + 0.04), 0.035, 0.22, seg=10)            # échappement
    # essuie-glaces
    for sx in (-0.6, 0.2):
        C.box('CarPlastic', (hw * 0.5 * sx, u_fb * L - overhang_r - 0.04, interp(belt, u_fb) + 0.05), (0.42, 0.02, 0.012), rot=(0, 0, 0.15))

    # type de véhicule : pick-up = benne ouverte à l'arrière ; fourgon = pas de lunette
    if P['kind'] == 'pickup':
        yb0, yb1 = yr + 0.02, (u_rb * L - overhang_r) + 0.02
        zbed = 1.08
        C.box('CarUnder', (0, (yb0 + yb1) / 2 + 0.0, zbed - 0.02), (hw * 1.9 * 0.93, yb1 - yb0 - 0.02, 0.02))
        for sx in (-1, 1):
            C.box('CarPaint', (sx * hw * 0.955, (yb0 + yb1) / 2, zbed + 0.13), (0.07, yb1 - yb0, 0.26), bevel=0.02)
        C.box('CarPaint', (0, yr + 0.03, zbed + 0.12), (hw * 1.9, 0.07, 0.24), bevel=0.02)
        C.box('CarPaint', (0, yb1, zbed + 0.13), (hw * 1.9, 0.07, 0.26), bevel=0.02)
    if P['kind'] == 'car' and name == 'suv':
        C.box('CarPlastic', (0, yr + 0.02, zbr + 0.14), (hw * 1.5, 0.05, 0.05))
        for sx in (-1, 1):
            C.box('CarPlastic', (sx * hw * 0.55, 0.15, P['roof'] + 0.045), (0.035, L * 0.34, 0.035))   # barres de toit

    # --- roues ---------------------------------------------------------------------------------------------
    for yw in (P['wb_r'] - overhang_r, P['wb_f'] - overhang_r):
        for sx in (-1, 1):
            cx = sx * P['track'] / 2
            tw = P['tw']
            # pneu : profil à flanc arrondi
            prof_t = []
            R_, rim = R, R * 0.62
            for a in range(0, 9):
                th = PI * a / 8
                prof_t.append((math.cos(th) * (tw / 2) * 0.96 * (-sx if False else 1), R_ - (tw * 0.14) * (1 - math.sin(th)) if False else 0))
            xs = [-tw / 2, -tw * 0.47, -tw * 0.40, -tw * 0.30, 0.0, tw * 0.30, tw * 0.40, tw * 0.47, tw / 2]
            rs = [rim + 0.012, rim + (R_ - rim) * 0.45, R_ - 0.015, R_ - 0.004, R_, R_ - 0.004, R_ - 0.015, rim + (R_ - rim) * 0.45, rim + 0.012]
            C.revolve_x('CarTire', (cx, yw, R_), list(zip(xs, rs)), seg=30, caps=False)
            # jante : disque creusé, branches, moyeu
            xo = tw / 2 * (1 if sx > 0 else -1)
            C.cylx('CarRim', (cx + xo * 0.78, yw, R_), rim, 0.03, seg=30)
            C.cylx('CarUnder', (cx + xo * 0.55, yw, R_), rim * 0.96, 0.05, seg=24)
            for sp in range(5):
                a = sp * 2 * PI / 5 + 0.3
                C.box('CarRim', (cx + xo * 0.86, yw + math.cos(a) * rim * 0.52, R_ + math.sin(a) * rim * 0.52), (0.028, rim * 0.62, 0.075), rot=(a - PI / 2, 0, 0), bevel=0.008)
            C.cylx('CarChrome', (cx + xo * 0.90, yw, R_), 0.055, 0.03, seg=16)
            # disque de frein, étrier
            C.cylx('CarUnder', (cx - xo * 0.25, yw, R_), rim * 0.82, 0.022, seg=26)
            C.box('CarChrome', (cx - xo * 0.1, yw + rim * 0.5, R_ + 0.04), (0.05, 0.14, 0.10)) if False else None
        # essieu
        C.cylx('CarUnder', (0, yw, R), 0.05, P['track'] - 0.1, seg=10)
    # fond plat noir (sous la caisse)
    C.box('CarUnder', (0, (P['wb_r'] + P['wb_f']) / 2 - overhang_r, zb + 0.05), (hw * 1.2, P['wb'], 0.05))
    return C


def export_dims(P, name):
    return dict(name=name, L=P['L'], W=P['W'], H=P['roof'] if P['kind'] != 'pickup' else P['roof'], R=P['R'], kind=P['kind'])


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    init_mats()
    col = bpy.context.collection
    meta = {}
    x0 = 0.0
    roots = []
    for name, P in MODELS.items():
        P = dict(P)
        C = build_car(name, P)
        root = C.build(col)
        meta[name] = dict(L=P['L'], W=P['W'], H=P['roof'], R=P['R'], wb=P['wb'], track=P['track'], kind=P['kind'])
        root.location = (0, x0, 0)
        roots.append(root)
        x0 += 10.0
    for r in roots:
        r.location = (0, 0, 0)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'cars_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_materials='EXPORT', export_apply=False)
    with open(os.path.join(OUT, 'cars_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, indent=1)
    os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'cars_pack.blend'))
    tris = 0
    for o in bpy.data.objects:
        if o.type == 'MESH':
            tris += sum(len(p.vertices) - 2 for p in o.data.polygons)
    print('CARS %d véhicules, %d triangles' % (len(MODELS), tris))
    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        for i, r in enumerate(roots):
            r.location = (0, i * 10.0, 0)
        for i, name in enumerate(MODELS):
            y0 = i * 10.0
            blh.preview(os.path.join(PREVIEW, 'car_%s_34.png' % name), (0.0, y0, 0.75), (-5.6, y0 - 5.4, 2.2), size=(1100, 650), lens=40)
            blh.preview(os.path.join(PREVIEW, 'car_%s_side.png' % name), (0.0, y0, 0.8), (9.0, y0, 1.0), size=(1100, 520), lens=40)
            blh.preview(os.path.join(PREVIEW, 'car_%s_front.png' % name), (0.0, y0, 0.8), (3.6, y0 + 7.0, 1.5), size=(900, 600), lens=40)


main()
