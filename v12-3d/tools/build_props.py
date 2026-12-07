"""STOMPED V9 : accessoires de piste réalistes modélisés dans Blender 5.3.

  blender --background --factory-startup --python build_props.py [-- dossier_apercus]

  - snowcat : dameuse de type PistenBully (chenilles à crampons, lame avant courbe, fraise et finisseur arrière,
              cabine vitrée, rampe lumineuse, feux, échappement, vérins hydrauliques) ;
  - cannon  : canon à neige à ventilateur sur mât (carter, anneau de buses, mât, armoire, tuyau d'eau).
Sorties (../assets_v10) : props_pack.glb et props_meta.json (position de la bouche du canon, etc.).
Repère : X droite, Y devant, Z haut, origine au sol au centre (voir blh.py).
"""
import bpy, bmesh, json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh
from blh import Kit
from mathutils import Vector

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
PI = math.pi


def snowcat_materials(k):
    k.mat('PB_Red', '#c4211d', 0.36, 0.12)
    k.mat('PB_RedDark', '#8f1713', 0.45, 0.12)
    k.mat('PB_White', '#e9ecef', 0.45, 0.05)
    k.mat('PB_Black', '#1b1e24', 0.55, 0.25)
    k.mat('PB_Steel', '#3b4048', 0.48, 0.65)
    k.mat('PB_Chrome', '#b9c0ca', 0.22, 0.9)
    k.mat('PB_Rubber', '#101215', 0.92, 0.0)
    k.mat('PB_Yellow', '#e8b516', 0.5, 0.1)
    k.mat('PB_Glass', '#16242f', 0.04, 0.3, alpha=0.52)
    k.mat('PB_LightWhite', '#ffffff', 0.2, 0.0, emit='#fff3d6', emit_strength=7.0)
    k.mat('PB_Amber', '#ff9a14', 0.3, 0.0, emit='#ff8a00', emit_strength=9.0)
    k.mat('PB_Tail', '#ff2a1c', 0.3, 0.0, emit='#ff2010', emit_strength=3.0)


def stadium_path(cy_back, cy_front, cz, R, n_arc=22, n_line=26):
    """Boucle fermée dans le plan YZ : renvoie [(y, z, ny, nz)] avec la normale extérieure."""
    pts = []
    for i in range(n_line):                 # dessus, de l'arrière vers l'avant
        t = i / n_line
        pts.append((cy_back + (cy_front - cy_back) * t, cz + R, 0.0, 1.0))
    for i in range(n_arc):                  # arc avant : du haut vers le bas
        a = PI / 2 - PI * i / n_arc
        pts.append((cy_front + R * math.cos(a), cz + R * math.sin(a), math.cos(a), math.sin(a)))
    for i in range(n_line):                 # dessous, de l'avant vers l'arrière
        t = i / n_line
        pts.append((cy_front + (cy_back - cy_front) * t, cz - R, 0.0, -1.0))
    for i in range(n_arc):                  # arc arrière : du bas vers le haut
        a = -PI / 2 - PI * i / n_arc
        pts.append((cy_back + R * math.cos(a), cz + R * math.sin(a), math.cos(a), math.sin(a)))
    return pts


def build_track(k, side):
    cx, w = side * 1.2, 0.86
    cz, R, yb, yf = 0.78, 0.62, -1.55, 1.55
    path = stadium_path(yb, yf, cz, R)
    # bande de caoutchouc (section rectangulaire fermée)
    rows = []
    th = 0.07
    for (y, z, ny, nz) in path + [path[0]]:
        a = Vector((cx - w / 2, y, z)); b = Vector((cx + w / 2, y, z))
        c = Vector((cx + w / 2, y + ny * th, z + nz * th)); d = Vector((cx - w / 2, y + ny * th, z + nz * th))
        rows.append([a, b, c, d, a.copy()])
    k.quad_strip('PB_Rubber', rows)
    # crampons (grousers)
    n = 46
    for i in range(n):
        y, z, ny, nz = path[int(i * len(path) / n)]
        phi = math.atan2(nz, ny) - PI / 2     # rotation autour de X qui aligne Z local sur la normale
        k.prim('PB_Steel', 'box', (cx, y + ny * (th + 0.028), z + nz * (th + 0.028)), (w * 0.96, 0.12, 0.055), rot=(phi, 0, 0), bevel=0.012)
    # guides centraux sur la face intérieure
    for i in range(0, len(path), 3):
        y, z, ny, nz = path[i]
        phi = math.atan2(nz, ny) - PI / 2
        k.prim('PB_Black', 'box', (cx, y - ny * 0.03, z - nz * 0.03), (0.07, 0.07, 0.05), rot=(phi, 0, 0))
    # barbotin arrière, galet tendeur avant, galets de roulement
    for (yy, rr) in ((yb, 0.55), (yf, 0.56)):
        k.cylx('PB_Steel', (cx, yy, cz), rr, w * 0.62, seg=26)
        k.cylx('PB_Chrome', (cx + side * (w * 0.31 + 0.01), yy, cz), rr * 0.45, 0.04, seg=20)
    for i in range(5):
        yy = -0.95 + i * 0.475
        k.cylx('PB_Steel', (cx, yy, cz - R + 0.27), 0.20, w * 0.56, seg=20)
        k.cylx('PB_Black', (cx + side * (w * 0.28 + 0.01), yy, cz - R + 0.27), 0.10, 0.04, seg=14)
    # bras de suspension et carter de chenille côté intérieur
    k.box('PB_Steel', (cx - side * 0.2, 0.0, cz + 0.05), (0.08, 3.2, 0.52), bevel=0.02)
    k.box('PB_Black', (cx - side * (w / 2 - 0.02), 0.0, cz + R * 0.55), (0.04, 3.3, 0.25), bevel=0.01)


def build_snowcat():
    k = Kit()
    snowcat_materials(k)
    for side in (-1, 1):
        build_track(k, side)

    # --- châssis et plateforme
    k.box('PB_RedDark', (0, 0, 1.0), (1.62, 5.2, 0.9), bevel=0.06)                      # corps entre chenilles
    k.box('PB_Red', (0, 0.05, 1.62), (3.28, 5.4, 0.22), bevel=0.07)                      # plateforme
    for side in (-1, 1):
        k.box('PB_Red', (side * 1.2, 0.2, 1.78), (1.0, 4.4, 0.20), bevel=0.07, taper=(0.9, 0.9))   # garde-boue
        k.box('PB_Black', (side * 1.2, 0.2, 1.64), (0.92, 4.5, 0.06))
        # bavettes caoutchouc avant et arrière
        k.box('PB_Rubber', (side * 1.2, 2.65, 1.45), (0.95, 0.04, 0.34))

    # --- cabine (structure sombre + vitrage + toit rouge)
    cab_y0, cab_y1, cab_z0, cab_z1, cw = -0.4, 1.8, 1.76, 3.14, 1.14
    k.box('PB_Black', (0, (cab_y0 + cab_y1) / 2, cab_z0 + 0.12), (2 * cw + 0.06, cab_y1 - cab_y0, 0.24), bevel=0.04)   # soubassement vitré
    for side in (-1, 1):
        k.box('PB_Glass', (side * (cw + 0.01), 0.62, 2.5), (0.03, 1.95, 0.95))                                      # vitre latérale
        k.box('PB_Black', (side * (cw + 0.02), 0.62, 2.0), (0.06, 2.1, 0.10))                                      # bas de la vitre
        k.box('PB_Black', (side * (cw + 0.02), 0.62, 3.0), (0.06, 2.1, 0.10))                                      # haut de la vitre
        k.box('PB_Black', (side * (cw + 0.03), 0.60, 2.5), (0.07, 0.08, 0.96))                                     # montant de porte
        k.box('PB_Steel', (side * (cw + 0.07), 1.05, 2.45), (0.05, 0.22, 0.06), bevel=0.01)                        # poignée
        k.box('PB_Black', (side * (cw - 0.03), cab_y0 + 0.04, 2.5), (0.18, 0.12, 1.16), bevel=0.03)                # montant arrière
        k.box('PB_Black', (side * (cw - 0.04), cab_y1 - 0.06, 2.42), (0.16, 0.12, 1.34), bevel=0.03, rot=(-0.10, 0, 0))   # montant avant
    k.box('PB_Glass', (0, 1.85, 2.5), (2 * cw - 0.2, 0.03, 1.12), rot=(-0.10, 0, 0))                                 # pare-brise incliné
    k.box('PB_Glass', (0, cab_y0 - 0.02, 2.5), (2 * cw - 0.3, 0.03, 0.95))                                             # lunette arrière
    k.box('PB_Red', (0, 0.62, 3.22), (2 * cw + 0.14, 2.7, 0.18), bevel=0.07)                                           # toit
    k.box('PB_White', (0, 0.62, 3.325), (2 * cw - 0.2, 2.35, 0.03))                                                    # panneau de toit clair
    for side in (-1, 1):                                                                                                # essuie-glace
        k.box('PB_Black', (side * 0.45, 1.88, 2.25), (0.9, 0.012, 0.025), rot=(-0.10, 0, 0.12 * side))
        k.beam('PB_Steel', (side * 1.5, 1.7, 2.55), (side * 1.18, 1.62, 2.7), 0.025, kind='cyl', seg=6)                   # rétro : bras
        k.box('PB_Black', (side * 1.52, 1.7, 2.55), (0.06, 0.3, 0.42), bevel=0.02)                                         # rétro : coque
    # rampe lumineuse : spots de travail + gyrophares
    k.box('PB_Black', (0, 1.55, 3.37), (1.9, 0.30, 0.07), bevel=0.02)
    for i in range(5):
        x = -0.8 + 0.4 * i
        k.prim('PB_LightWhite', 'cyl', (x, 1.72, 3.40), (0.085, 0.085, 0.06), rot=(-PI / 2 + 0.2, 0, 0), seg=14)
    for side in (-1, 1):
        k.prim('PB_Black', 'cyl', (side * 0.96, -0.12, 3.35), (0.12, 0.12, 0.1), seg=12)
        k.prim('PB_Amber', 'cyl', (side * 0.96, -0.12, 3.46), (0.10, 0.10, 0.14), seg=14)
        k.prim('PB_LightWhite', 'cyl', (side * 1.10, 1.45, 3.37), (0.07, 0.07, 0.05), rot=(-PI / 2, 0, 0), seg=12)
    k.beam('PB_Black', (-0.7, -0.15, 3.3), (-0.7, -0.35, 3.95), 0.012, kind='cyl', seg=6)                                # antenne

    # --- compartiment moteur
    k.box('PB_Red', (0, -1.55, 2.15), (2.7, 2.35, 0.95), bevel=0.09, taper=(0.93, 0.9))
    k.box('PB_Black', (0, -2.75, 2.05), (2.2, 0.06, 0.55), bevel=0.02)                                                    # grille arrière
    for side in (-1, 1):
        for j in range(7):
            k.box('PB_Black', (side * 1.40, -1.55 + (j - 3) * 0.28, 2.2), (0.04, 0.06, 0.62), rot=(0, 0, 0))             # grille latérale
        k.box('PB_Black', (side * 1.37, -1.55, 2.2), (0.04, 2.0, 0.7), bevel=0.01)
        k.box('PB_Tail', (side * 1.0, -2.77, 1.88), (0.30, 0.05, 0.12), bevel=0.02)                                       # feux arrière
    k.prim('PB_Chrome', 'cyl', (-0.78, -1.05, 2.9), (0.075, 0.075, 1.05), seg=12)                                        # échappement
    k.prim('PB_Black', 'cyl', (-0.78, -1.05, 3.44), (0.09, 0.09, 0.07), seg=12)
    k.prim('PB_Steel', 'cyl', (0.74, -0.85, 2.82), (0.16, 0.16, 0.74), seg=14)                                           # filtre à air
    k.prim('PB_Black', 'cyl', (0.74, -0.85, 3.22), (0.18, 0.18, 0.06), seg=14)

    # --- capot avant
    k.box('PB_Red', (0, 2.3, 1.97), (2.3, 1.15, 0.38), bevel=0.07, taper=(0.9, 0.8))
    for side in (-1, 1):
        k.prim('PB_LightWhite', 'cyl', (side * 0.78, 2.88, 2.0), (0.11, 0.11, 0.05), rot=(-PI / 2, 0, 0), seg=14)
        k.box('PB_Black', (side * 0.78, 2.86, 2.0), (0.34, 0.04, 0.22), bevel=0.02)
    k.box('PB_White', (0, 2.0, 2.18), (2.0, 0.02, 0.02))

    # --- marches et rampes
    for i in range(3):
        k.box('PB_Steel', (-1.62, 0.55 - i * 0.0, 0.62 + i * 0.30), (0.34, 0.62, 0.05), bevel=0.012)
    for yy in (0.28, 0.82):
        k.beam('PB_Steel', (-1.74, yy, 0.72), (-1.74, yy, 1.62), 0.022, kind='cyl', seg=8)
    k.beam('PB_Steel', (-1.74, 0.28, 1.45), (-1.74, 0.82, 1.45), 0.022, kind='cyl', seg=8)
    for side in (-1, 1):                                                                                                  # garde-corps de plateforme
        k.beam('PB_Steel', (side * 1.6, -2.3, 2.05), (side * 1.6, -0.5, 2.05), 0.022, kind='cyl', seg=8)

    # --- lame avant (profil courbe) + châssis de poussée
    prof = [(3.78, 0.05), (3.62, 0.36), (3.46, 0.66), (3.40, 0.95), (3.50, 1.22)]
    bw = 4.3
    for (y0, z0), (y1, z1) in zip(prof, prof[1:]):
        L = math.hypot(y1 - y0, z1 - z0)
        ang = math.atan2(z1 - z0, y1 - y0) - PI / 2
        k.box('PB_Red', (0, (y0 + y1) / 2, (z0 + z1) / 2), (bw, 0.06, L + 0.015), rot=(ang, 0, 0), bevel=0.008)
    k.box('PB_Steel', (0, 3.80, 0.06), (bw, 0.11, 0.12), bevel=0.012)                                                    # lame d'attaque
    k.box('PB_Yellow', (0, 3.52, 1.26), (bw, 0.10, 0.10), bevel=0.02)                                                    # bourrelet de haut
    for i in range(8):                                                                                                    # nervures arrière
        x = -1.85 + i * (3.7 / 7)
        k.box('PB_Steel', (x, 3.28, 0.62), (0.07, 0.34, 1.0), rot=(0.18, 0, 0), bevel=0.01)
    for side in (-1, 1):                                                                                                  # ailes latérales
        k.box('PB_Red', (side * 2.22, 3.55, 0.64), (0.06, 0.95, 1.05), rot=(0, 0, side * 0.42), bevel=0.01)
        k.box('PB_Steel', (side * 2.30, 3.72, 0.06), (0.06, 0.55, 0.12))
        k.beam('PB_Steel', (side * 0.95, 1.75, 1.15), (side * 1.45, 3.35, 0.72), 0.095, 0.16, bevel=0.015)               # bras de poussée
        k.beam('PB_Chrome', (side * 0.75, 2.05, 1.85), (side * 1.25, 3.15, 1.22), 0.05, kind='cyl', seg=12)                # vérin (tige)
        k.beam('PB_Steel', (side * 0.72, 2.0, 1.88), (side * 0.9, 2.5, 1.65), 0.085, kind='cyl', seg=12)                   # vérin (corps)
    k.beam('PB_Chrome', (0.0, 2.3, 1.9), (0.0, 3.4, 1.2), 0.04, kind='cyl', seg=12)                                        # vérin d'inclinaison

    # --- fraise et finisseur arrière
    k.cylx('PB_Steel', (0, -3.28, 0.62), 0.44, 3.9, seg=22)
    k.box('PB_Black', (0, -3.28, 1.14), (3.96, 0.9, 0.12), bevel=0.04)                                                   # capot de fraise
    for i in range(24):
        x = -1.84 + i * 0.16
        k.prim('PB_Steel', 'cone', (x, -3.28, 0.10), (0.05, 0.05, 0.2), rot=(PI, 0, 0), r2=0.012, seg=6)                  # dents
    for side in (-1, 1):
        k.cylx('PB_Chrome', (side * 1.99, -3.28, 0.66), 0.28, 0.06, seg=18)
        k.beam('PB_Steel', (side * 1.12, -2.55, 1.35), (side * 1.45, -3.3, 0.72), 0.095, 0.15, bevel=0.015)               # bras de relevage
        k.beam('PB_Chrome', (side * 0.85, -2.45, 1.9), (side * 1.2, -3.25, 1.05), 0.045, kind='cyl', seg=12)
    k.box('PB_Rubber', (0, -4.20, 0.43), (4.0, 1.2, 0.06), rot=(-0.40, 0, 0))                                            # tapis finisseur
    for i in range(15):
        x = -1.82 + i * (3.64 / 14)
        k.box('PB_Black', (x, -4.19, 0.47), (0.07, 1.16, 0.045), rot=(-0.40, 0, 0))                                      # stries
    k.box('PB_Steel', (0, -3.62, 0.76), (4.0, 0.08, 0.10), bevel=0.012)
    for side in (-1, 1):
        k.box('PB_Steel', (side * 2.02, -4.19, 0.45), (0.06, 1.18, 0.1), rot=(-0.40, 0, 0))
    root = k.build('snowcat')
    return root


def build_cannon():
    k = Kit()
    k.mat('GunWhite', '#e6eaef', 0.42, 0.08)
    k.mat('GunBlue', '#1c5fc4', 0.40, 0.12)
    k.mat('GunSteel', '#8f98a5', 0.40, 0.78)
    k.mat('GunDark', '#22262d', 0.6, 0.35)
    k.mat('GunBrass', '#c9a24a', 0.35, 0.8)
    k.mat('GunHose', '#12306b', 0.8, 0.0)
    k.mat('GunLight', '#3dff7a', 0.3, 0.0, emit='#22ff66', emit_strength=5.0)
    k.mat('GunGrill', '#2c3037', 0.6, 0.5)
    # pied et mât
    k.prim('GunSteel', 'cyl', (0, 0, 0.04), (0.58, 0.58, 0.08), seg=24)
    for i in range(8):
        a = i * PI / 4
        k.prim('GunDark', 'cyl', (0.47 * math.cos(a), 0.47 * math.sin(a), 0.11), (0.035, 0.035, 0.07), seg=6)
    k.prim('GunSteel', 'cyl', (0, 0, 1.55), (0.15, 0.15, 3.0), r2=0.10, seg=18)
    k.prim('GunSteel', 'cyl', (0, 0, 0.30), (0.20, 0.20, 0.50), seg=18)
    k.box('GunWhite', (0.0, 0.50, 0.55), (0.58, 0.34, 0.92), bevel=0.03)                           # armoire électrique
    k.box('GunSteel', (0.0, 0.675, 0.55), (0.50, 0.01, 0.84))
    k.prim('GunLight', 'cyl', (0.2, 0.69, 0.92), (0.025, 0.025, 0.02), rot=(-PI / 2, 0, 0), seg=10)
    k.beam('GunHose', (0.34, -0.55, 0.02), (0.16, -0.12, 0.30), 0.06, kind='cyl', seg=10)             # tuyau d'eau
    k.beam('GunHose', (0.34, -0.55, 0.02), (0.60, -1.4, 0.04), 0.06, kind='cyl', seg=10)
    k.prim('GunBrass', 'cyl', (0.16, -0.10, 0.34), (0.075, 0.075, 0.12), seg=12)
    k.beam('GunDark', (0.0, 0.34, 0.3), (0.0, 0.2, 2.9), 0.022, kind='cyl', seg=6)                    # gaine de câbles
    # tête orientable : fourche + carter incliné de 24° vers l'avant
    pitch = math.radians(24.0)
    pz = 3.05
    k.box('GunSteel', (0, 0, pz - 0.05), (0.36, 0.34, 0.20), bevel=0.04)
    for side in (-1, 1):
        k.box('GunSteel', (side * 0.40, 0.0, pz + 0.18), (0.06, 0.36, 0.78), bevel=0.02)
    k.cylx('GunDark', (0, 0.0, pz + 0.38), 0.07, 0.95, seg=12)
    d = Vector((0, math.cos(pitch), math.sin(pitch)))
    c0 = Vector((0, 0.05, pz + 0.38))                                # axe de rotation de la tête
    centre = c0 + d * 0.55
    rot = (pitch - PI / 2, 0, 0)                                      # fait pointer l'axe Z du cylindre vers d
    # carter principal
    k.prim('GunWhite', 'cyl', centre, (0.60, 0.60, 2.1), rot=rot, seg=32)
    for t in (-0.7, -0.2, 0.3, 0.8):
        k.prim('GunSteel', 'cyl', centre + d * t, (0.615, 0.615, 0.05), rot=rot, seg=32)
    k.prim('GunBlue', 'cyl', centre + d * 0.1, (0.612, 0.612, 0.36), rot=rot, seg=32)                # bandeau bleu
    # entrée d'air arrière : cône + grille
    k.prim('GunGrill', 'cone', centre - d * 1.28, (0.60, 0.60, 0.46), rot=rot, r2=0.22, seg=28)
    k.prim('GunDark', 'cyl', centre - d * 1.55, (0.26, 0.26, 0.20), rot=rot, seg=20)
    # front : anneau de buses + grille de ventilateur
    front = centre + d * 1.08
    k.prim('GunBlue', 'cyl', front, (0.68, 0.68, 0.14), rot=rot, seg=36)
    k.prim('GunSteel', 'cyl', front + d * 0.02, (0.62, 0.62, 0.11), rot=rot, seg=36)
    fan = centre + d * 1.0
    k.prim('GunDark', 'cyl', fan - d * 0.10, (0.52, 0.52, 0.04), rot=rot, seg=28)       # fond sombre derrière les pales
    k.prim('GunSteel', 'cyl', fan + d * 0.04, (0.12, 0.12, 0.10), rot=rot, seg=14)
    up = Vector((0, -math.sin(pitch), math.cos(pitch)))
    for i in range(7):                                               # pales du ventilateur vues derrière la grille
        a = i * 2 * PI / 7
        v = up * math.cos(a) * 0.30 + Vector((1, 0, 0)) * math.sin(a) * 0.30
        k.beam('GunDark', fan + d * 0.02, fan + d * 0.02 + v, 0.04, 0.012)
    for r in (0.20, 0.36, 0.50):                                     # grille de protection concentrique
        for i in range(24):
            a0, a1 = i * 2 * PI / 24, (i + 1) * 2 * PI / 24
            p0 = fan + d * 0.07 + up * math.cos(a0) * r + Vector((1, 0, 0)) * math.sin(a0) * r
            p1 = fan + d * 0.07 + up * math.cos(a1) * r + Vector((1, 0, 0)) * math.sin(a1) * r
            k.beam('GunSteel', p0, p1, 0.012, kind='cyl', seg=4)
    for i in range(8):
        a = i * PI / 4
        v = up * math.cos(a) + Vector((1, 0, 0)) * math.sin(a)
        k.beam('GunSteel', fan + d * 0.07, fan + d * 0.07 + v * 0.52, 0.012, kind='cyl', seg=4)
    # buses sur l'anneau avant
    for i in range(30):
        a = i * 2 * PI / 30
        v = up * math.cos(a) + Vector((1, 0, 0)) * math.sin(a)
        p = front + d * 0.10 + v * 0.66
        k.prim('GunBrass', 'cyl', p + d * 0.05, (0.028, 0.028, 0.12), rot=rot, seg=8)
        k.prim('GunDark', 'cyl', p + d * 0.12, (0.012, 0.012, 0.02), rot=rot, seg=6)
    # collecteur d'eau (anneau) et conduite qui descend le long du carter
    for i in range(36):
        a0, a1 = i * 2 * PI / 36, (i + 1) * 2 * PI / 36
        p0 = front + d * 0.02 + up * math.cos(a0) * 0.70 + Vector((1, 0, 0)) * math.sin(a0) * 0.70
        p1 = front + d * 0.02 + up * math.cos(a1) * 0.70 + Vector((1, 0, 0)) * math.sin(a1) * 0.70
        k.beam('GunSteel', p0, p1, 0.035, kind='cyl', seg=6)
    k.beam('GunSteel', front + Vector((0.62, 0, 0)) - d * 0.0, centre - d * 1.1 + Vector((0.64, 0, -0.1)), 0.035, kind='cyl', seg=8)
    k.beam('GunHose', centre - d * 1.1 + Vector((0.64, 0, -0.1)), Vector((0.22, 0.05, 2.75)), 0.04, kind='cyl', seg=8)
    k.beam('GunHose', Vector((0.22, 0.05, 2.75)), Vector((0.14, 0.0, 0.33)), 0.04, kind='cyl', seg=8)
    # balise de statut sur le carter
    k.prim('GunLight', 'cyl', centre + up * 0.62 - d * 0.1, (0.04, 0.04, 0.04), rot=rot, seg=8)
    root = k.build('cannon')
    mouth = front + d * 0.15
    meta = dict(mouth=[round(mouth.x, 3), round(mouth.y, 3), round(mouth.z, 3)], dir=[0, round(d.y, 4), round(d.z, 4)], pitchDeg=24.0, radius=0.62)
    return root, meta


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cat = build_snowcat()
    gun, gmeta = build_cannon()
    meta = {'cannon': gmeta, 'snowcat': dict(length=9.9, width=4.3, height=3.5)}
    with open(os.path.join(OUT, 'props_meta.json'), 'w', encoding='utf-8') as fh:
        json.dump(meta, fh, separators=(',', ':'))
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, 'props_pack.glb'), export_format='GLB', export_yup=True,
                              export_normals=True, export_materials='EXPORT', export_apply=True)
    gun.location = (8.0, 0, 0)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'props_pack.blend'))
    print('PROPS OK', sum(len(o.data.polygons) for o in bpy.data.objects if o.type == 'MESH'), 'faces')
    if PREVIEW:
        blh.preview(os.path.join(PREVIEW, 'snowcat_a.png'), (0, 0, 1.6), (9.5, 9.0, 5.0))
        blh.preview(os.path.join(PREVIEW, 'snowcat_b.png'), (0, -0.5, 1.6), (-9.5, -9.5, 4.5))
        blh.preview(os.path.join(PREVIEW, 'cannon_a.png'), (8.0, 0.4, 2.6), (13.5, 7.5, 3.4), size=(1100, 900), lens=40)
        blh.preview(os.path.join(PREVIEW, 'cannon_b.png'), (8.0, 0.2, 3.0), (5.0, -6.5, 3.0), size=(1100, 900), lens=40)


main()
