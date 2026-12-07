"""STOMPED V12 : voile de speedriding réaliste (profil shark-nose à caissons ouverts, cloisons internes,
pattes d'attache, suspentage complet ramifié A/B/C + freins) + sellette split-legs détaillée, exportées en .glb Draco.

  blender --background --factory-startup --python build_wing.py [-- dossier_apercus]

Repère Blender : X = droite, Y = devant, Z = haut (export glTF +Y up -> Y devant devient -Z dans Three.js).
Sorties (../assets_v10) :
  - wing_canopy.glb  (binaire Draco : aile + cloisons + pattes + suspentage complet 3D)
  - wing_harness.glb (binaire Draco : sellette split-legs détaillée + élévateurs A/B/C + maillons + poignées)
  - wing_pack.glb    (binaire Draco : pack combiné)
  - wing_meta.json   (géométrie aérodynamique + topologie complète du suspentage ramifié pour l'animation temps réel)
"""
import bpy, bmesh, json, math, os, sys
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blh

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'assets_v10')
PREVIEW = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else None
PI = math.pi

SPAN, CHORD, ARC_R = 5.6, 2.35, 3.65
CELLS = 18
SUB_PER_CELL = 4
NX = CELLS * SUB_PER_CELL     # 72 tranches en envergure : chaque cloison tombe pile sur un indice entier
NU_TOP, NU_BOT = 20, 16       # points extrados (0 -> bord de fuite) et intrados (bouche -> bord de fuite)
INTAKE_X0 = 0.068             # bouche d'entrée d'air shark-nose ouverte de x=0 à x=6.8 % de corde


def naca_thick(x, t=0.155):
    x = max(0.0, min(1.0, x))
    return 5.0 * t * (0.2969 * math.sqrt(x) - 0.1260 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1015 * x ** 4)


def shark_camber(x):
    """Cambrure speedriding à léger shark-nose : creux porteur à 32 % de corde, bord de fuite pincé."""
    x = max(0.0, min(1.0, x))
    return 0.068 * math.sin(PI * (x ** 0.82)) * (1.0 - 0.36 * x)


def span_frame(u):
    """Cadre géométrique à la coordonnée d'envergure u ∈ [-1, 1] : centre d'arc, normale, corde, flèche."""
    half = SPAN * 0.5
    xs = u * half
    th = xs / ARC_R
    # Planforme elliptique moderne de speedriding (corde réduite en bout d'aile + légère flèche arrière)
    taper = max(0.34, math.sqrt(max(0.0, 1.0 - 0.86 * u * u)))
    ch = CHORD * taper
    sweep = -0.26 * (u * u) * half * 0.38
    px = ARC_R * math.sin(th)
    zc = -ARC_R * (1.0 - math.cos(th))
    nrm = Vector((-math.sin(th), 0.0, math.cos(th)))
    tang = Vector((math.cos(th), 0.0, math.sin(th)))
    return px, sweep, zc, ch, th, nrm, tang


def airfoil_point(u, x, top=True, balloon=True):
    """Point 3D sur l'extrados (top=True) ou l'intrados (top=False) à (u, x ∈ [0, 1])."""
    px, sweep, zc, ch, _, nrm, _ = span_frame(u)
    tip_close = min(1.0, (1.0 - abs(u)) / 0.045) ** 0.55
    yt = naca_thick(x) * ch * tip_close
    cm = shark_camber(x) * ch * tip_close

    if top:
        # Extrados bombé + nez shark-nose plongeant légèrement à x -> 0
        nose_droop = -0.014 * ch * math.exp(-x / 0.045) * tip_close
        z_loc = cm + yt * 1.04 + nose_droop
    else:
        # Intrados tendu reculé derrière la bouche d'entrée d'air (shark-nose lip)
        lip_up = 0.020 * ch * math.exp(-max(0.0, x - INTAKE_X0) / 0.04) * tip_close
        z_loc = cm - yt * 0.56 + lip_up

    if balloon and abs(u) < 0.985:
        cell_f = (u * 0.5 + 0.5) * CELLS
        puff = math.sin(PI * (cell_f % 1.0)) ** 0.82
        env_x = math.sin(PI * min(1.0, max(0.0, x))) ** 0.58
        # Mini-ribs au bord de fuite : ballonnement resserré après 78 % de corde
        if x > 0.78:
            puff = 0.55 * puff + 0.45 * (math.sin(2.0 * PI * (cell_f % 1.0)) ** 2)
        z_loc += (0.052 if top else -0.016) * puff * env_x * tip_close * (ch / CHORD)

    # Origine de la voile à 36 % de la corde centrale (point d'attache aérodynamique)
    y_fwd = sweep + (0.36 - x) * ch
    return Vector((px, y_fwd, zc)) + nrm * z_loc


def panel_color(u, x, top=True):
    """Charte graphique alpine speedriding : bord d'attaque carbone, bandes asymétriques orange vif / blanc glacier / bleu nuit."""
    cell_f = (u * 0.5 + 0.5) * CELLS
    ci = min(CELLS - 1, max(0, int(cell_f)))
    seam = min(cell_f % 1.0, 1.0 - (cell_f % 1.0)) < 0.038
    if seam and abs(u) < 0.99:
        return (0.09, 0.10, 0.13)
    if x < 0.075:
        return (0.08, 0.09, 0.12)  # renfort mylar bord d'attaque
    if x > 0.945:
        return (0.11, 0.12, 0.16)  # galon bord de fuite
    if top:
        if ci in (0, 1, 16, 17):
            return (0.10, 0.14, 0.24)   # stabilos bleu nuit profond
        if ci in (7, 8, 9, 10):
            return (0.96, 0.97, 0.99) if x < 0.68 else (1.0, 0.32, 0.06)
        if ci in (2, 3, 14, 15):
            return (1.0, 0.30, 0.05)
        return (1.0, 0.50, 0.07) if ci % 2 == 0 else (0.95, 0.96, 0.98)
    else:
        if ci in (0, 1, 16, 17):
            return (0.12, 0.16, 0.26)
        if x < 0.22 and ci in (5, 6, 11, 12):
            return (1.0, 0.34, 0.06)
        return (0.78, 0.81, 0.86) if ci in (7, 8, 9, 10) else (0.24, 0.27, 0.33)


def build_canopy():
    """Construit l'aile à caissons ouverts : extrados, intrados, cloisons internes, lèvres d'entrée d'air, stabilos et pattes."""
    bm = bmesh.new()
    cl = bm.verts.layers.float_color.new('Col')

    xs_top = [0.5 * (1.0 - math.cos(PI * k / (NU_TOP - 1))) for k in range(NU_TOP)]
    xs_bot = [INTAKE_X0 + (1.0 - INTAKE_X0) * (0.5 * (1.0 - math.cos(PI * k / (NU_BOT - 1)))) for k in range(NU_BOT)]

    top_grid, bot_grid = [], []
    for i in range(NX + 1):
        u = -1.0 + 2.0 * i / NX
        t_row, b_row = [], []
        for k, x in enumerate(xs_top):
            p = airfoil_point(u, x, top=True, balloon=True)
            c = panel_color(u, x, top=True)
            v = bm.verts.new(p)
            v[cl] = (c[0], c[1], c[2], 1.0)
            t_row.append(v)
        for k, x in enumerate(xs_bot):
            # Au bord de fuite (dernier point), on soude l'intrados sur l'extrados pour une fuite nette
            if k == NU_BOT - 1:
                b_row.append(t_row[-1])
            else:
                p = airfoil_point(u, x, top=False, balloon=True)
                c = panel_color(u, x, top=False)
                v = bm.verts.new(p)
                v[cl] = (c[0], c[1], c[2], 1.0)
                b_row.append(v)
        top_grid.append(t_row)
        bot_grid.append(b_row)

    # Faces extrados (normales vers le haut/extérieur)
    for i in range(NX):
        for k in range(NU_TOP - 1):
            try:
                f = bm.faces.new((top_grid[i][k], top_grid[i + 1][k], top_grid[i + 1][k + 1], top_grid[i][k + 1]))
                f.smooth = True
            except ValueError:
                pass

    # Faces intrados (normales vers le bas/extérieur)
    for i in range(NX):
        for k in range(NU_BOT - 1):
            v00, v10 = bot_grid[i][k], bot_grid[i + 1][k]
            v11, v01 = bot_grid[i + 1][k + 1], bot_grid[i][k + 1]
            try:
                if v11 == v01:
                    f = bm.faces.new((v00, v01, v10))
                else:
                    f = bm.faces.new((v00, v01, v11, v10))
                f.smooth = True
            except ValueError:
                pass

    # Fond sombre reculé des bouches d'entrée d'air (cloison interne visible à x ≈ 14 % pour donner la vraie profondeur des caissons)
    for i in range(NX):
        u0 = -1.0 + 2.0 * i / NX
        u1 = -1.0 + 2.0 * (i + 1) / NX
        if abs(u0) > 0.96 or abs(u1) > 0.96:
            # En bout d'aile, on referme la bouche proprement
            try:
                f = bm.faces.new((top_grid[i][0], bot_grid[i][0], bot_grid[i + 1][0], top_grid[i + 1][0]))
                f.smooth = True
            except ValueError:
                pass
            continue
        # Paroi intérieure sombre légèrement en retrait derrière la bouche ouverte (simulation de la chambre interne du caisson)
        x_in = 0.14
        vt0 = bm.verts.new(airfoil_point(u0, x_in, top=True, balloon=False))
        vt1 = bm.verts.new(airfoil_point(u1, x_in, top=True, balloon=False))
        vb0 = bm.verts.new(airfoil_point(u0, x_in, top=False, balloon=False))
        vb1 = bm.verts.new(airfoil_point(u1, x_in, top=False, balloon=False))
        for vv in (vt0, vt1, vb0, vb1):
            vv[cl] = (0.04, 0.045, 0.06, 1.0)
        try:
            # Plafond interne de bouche + plancher interne + fond sombre
            bm.faces.new((top_grid[i][0], vt0, vt1, top_grid[i + 1][0]))
            bm.faces.new((bot_grid[i + 1][0], vb1, vb0, bot_grid[i][0]))
            bm.faces.new((vt0, vb0, vb1, vt1))
        except ValueError:
            pass

    # Cloisons internes (ribs) à chaque frontière de caisson + fermeture des 2 bouts d'aile + winglets stabilos
    rib_xs = [0.02, 0.07, 0.15, 0.28, 0.44, 0.62, 0.80, 0.95]
    for ci in range(CELLS + 1):
        u = -1.0 + 2.0 * ci / CELLS
        r_top, r_bot = [], []
        col_rib = (0.10, 0.12, 0.18, 1.0) if ci in (0, CELLS) else (0.08, 0.085, 0.11, 1.0)
        for x in rib_xs:
            vt = bm.verts.new(airfoil_point(u, x, top=True, balloon=False))
            vb = bm.verts.new(airfoil_point(u, max(x, INTAKE_X0 if ci not in (0, CELLS) else 0.01), top=False, balloon=False))
            vt[cl] = col_rib
            vb[cl] = col_rib
            r_top.append(vt)
            r_bot.append(vb)
        for k in range(len(rib_xs) - 1):
            try:
                verts = (r_top[k], r_bot[k], r_bot[k + 1], r_top[k + 1]) if ci < CELLS else (r_top[k], r_top[k + 1], r_bot[k + 1], r_bot[k])
                f = bm.faces.new(verts)
                f.smooth = False
            except ValueError:
                pass

    # Winglets / stabilos aérodynamiques aux deux extrémités
    for su in (-1.0, 1.0):
        px, sweep, zc, ch, _, nrm, _ = span_frame(su * 0.992)
        w_pts_front, w_pts_back = [], []
        for kz in range(5):
            zf = kz / 4.0
            drop = -nrm * (0.22 * zf) + Vector((su * 0.03 * math.sin(PI * zf), -0.05 * zf, 0.0))
            pf = airfoil_point(su * 0.992, 0.12 + 0.12 * zf, top=False, balloon=False) + drop
            pb = airfoil_point(su * 0.992, 0.88 - 0.08 * zf, top=False, balloon=False) + drop
            vf, vb = bm.verts.new(pf), bm.verts.new(pb)
            c_st = (1.0, 0.32, 0.06, 1.0) if kz >= 2 else (0.10, 0.14, 0.24, 1.0)
            vf[cl] = c_st
            vb[cl] = c_st
            w_pts_front.append(vf)
            w_pts_back.append(vb)
        for kz in range(4):
            try:
                f = bm.faces.new((w_pts_front[kz], w_pts_back[kz], w_pts_back[kz + 1], w_pts_front[kz + 1]))
                f.smooth = True
            except ValueError:
                pass

    # Pattes d'attache en tissu renforcé sous les nervures porteuses
    anchors, cascades = compute_rigging_topology()
    for a in anchors:
        p = Vector((a['p'][0], a['p'][1], a['p'][2]))
        _, _, _, _, _, nrm, _ = span_frame(a['u'])
        dn = -nrm
        v1 = bm.verts.new(p + Vector((0, 0.022, 0)))
        v2 = bm.verts.new(p + Vector((0, -0.022, 0)))
        v3 = bm.verts.new(p + dn * 0.042 + Vector((0, -0.008, 0)))
        v4 = bm.verts.new(p + dn * 0.042 + Vector((0, 0.008, 0)))
        for vv in (v1, v2, v3, v4):
            vv[cl] = (0.08, 0.08, 0.10, 1.0)
        try:
            bm.faces.new((v1, v2, v3, v4))
        except ValueError:
            pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('wing_canopy_mesh')
    bm.to_mesh(me)
    nv, nf = len(bm.verts), len(bm.faces)
    bm.free()
    me.color_attributes.active_color_index = 0
    me.color_attributes.render_color_index = 0
    mat = blh.make_material('WingFabric', '#ffffff', rough=0.46, vertex_colors=True)
    mat.use_backface_culling = False
    me.materials.append(mat)
    ob = bpy.data.objects.new('wing_canopy', me)
    bpy.context.collection.objects.link(ob)
    print('WING canopy : %d sommets, %d faces' % (nv, nf))
    return ob, anchors, cascades


def compute_rigging_topology():
    """Calcule le suspentage complet ramifié (pattes intrados -> galerie haute -> fourches intermédiaires -> élévateurs A/B/C + freins).
    Dans le repère local de wing_canopy (aile centrée à z=0, maillons du pilote situés vers z = -4.85 m sous l'aile).
    """
    # Nervures porteuses : 1 cloison sur 2 en partant du centre de chaque demi-aile (4 nervures porteuses par demi-aile = 8 + stabilos)
    rib_indices_half = [1, 3, 5, 7, 8]  # indices de demi-cellules depuis le centre (sur 9 par côté)
    rows_spec = [('A', 0.17), ('B', 0.44), ('C', 0.71)]
    anchors = []

    # Points maillons A/B/C et poulies de frein exprimés dans le repère de l'aile en vol nominal (canopy pos = (0, +0.20, +4.95) au-dessus des maillons)
    # Maillons sellette dans repère skieur : X = ±0.22, Y_fwd = +0.02, Z = 1.83 -> relatif à l'aile (0, -0.18, -4.95)
    riser_local = {
        (-1, 'A'): Vector((-0.22, 0.060, -4.90)),
        (-1, 'B'): Vector((-0.22, 0.020, -4.895)),
        (-1, 'C'): Vector((-0.22, -0.022, -4.90)),
        (-1, 'K'): Vector((-0.285, -0.010, -4.98)),
        (1, 'A'): Vector((0.22, 0.060, -4.90)),
        (1, 'B'): Vector((0.22, 0.020, -4.895)),
        (1, 'C'): Vector((0.22, -0.022, -4.90)),
        (1, 'K'): Vector((0.285, -0.010, -4.98)),
    }

    cascades = {'nodes': [], 'segments': []}
    # Pour chaque côté (-1 gauche, +1 droite) et chaque rangée A/B/C : 5 pattes -> 2 fourches hautes -> 1 suspente basse vers l'élévateur
    for side in (-1, 1):
        for rname, xc in rows_spec:
            side_tabs = []
            for idx_k, rc in enumerate(rib_indices_half):
                u = side * (rc / 9.0) * 0.96
                if idx_k == 4 and rname != 'B':
                    continue  # stabilo porté par la suspente de stabilo (rangée B)
                p = airfoil_point(u, xc, top=False, balloon=False)
                _, _, _, _, _, nrm, _ = span_frame(u)
                p_tab = p - nrm * 0.038
                aid = len(anchors)
                anchors.append({
                    'id': aid, 'row': rname, 'side': side, 'u': round(u, 4),
                    'p': [round(p_tab.x, 4), round(p_tab.y, 4), round(p_tab.z, 4)],
                })
                side_tabs.append((aid, p_tab))

            r_end = riser_local[(side, rname)]
            # Groupe intérieur (2 premières pattes) et groupe extérieur (pattes restantes) -> 2 fourches à 58 % de hauteur
            g_in = side_tabs[:2]
            g_out = side_tabs[2:]
            fork_ids = []
            for grp in (g_in, g_out):
                avg_top = sum((pt for _, pt in grp), Vector((0, 0, 0))) / len(grp)
                fk_pos = avg_top.lerp(r_end, 0.42)
                nid = len(cascades['nodes'])
                cascades['nodes'].append({
                    'id': nid, 'side': side, 'row': rname, 'wRiser': 0.42,
                    'pCanopy': [round(fk_pos.x, 4), round(fk_pos.y, 4), round(fk_pos.z, 4)],
                })
                for aid, _ in grp:
                    cascades['segments'].append(['tab_fork', aid, nid, rname, side])
                fork_ids.append((nid, fk_pos))

            # Fourche basse principale (74 % vers l'élévateur) -> maillon A/B/C
            avg_fk = (fork_ids[0][1] + fork_ids[1][1]) * 0.5
            main_pos = avg_fk.lerp(r_end, 0.56)
            mid_id = len(cascades['nodes'])
            cascades['nodes'].append({
                'id': mid_id, 'side': side, 'row': rname, 'wRiser': 0.74,
                'pCanopy': [round(main_pos.x, 4), round(main_pos.y, 4), round(main_pos.z, 4)],
            })
            for nid, _ in fork_ids:
                cascades['segments'].append(['fork_fork', nid, mid_id, rname, side])
            cascades['segments'].append(['fork_riser', mid_id, rname, rname, side])

        # Patte d'oie de frein au bord de fuite (5 brins par côté -> 2 fourches -> drisse principale de frein)
        brk_tabs = []
        for bk in (2, 4, 6, 7, 8):
            u = side * (bk / 9.0) * 0.94
            p = airfoil_point(u, 0.985, top=False, balloon=False)
            aid = len(anchors)
            anchors.append({
                'id': aid, 'row': 'K', 'side': side, 'u': round(u, 4),
                'p': [round(p.x, 4), round(p.y, 4), round(p.z, 4)],
            })
            brk_tabs.append((aid, p))

        k_end = riser_local[(side, 'K')]
        bf_ids = []
        for grp in (brk_tabs[:2], brk_tabs[2:]):
            avg_top = sum((pt for _, pt in grp), Vector((0, 0, 0))) / len(grp)
            fk_pos = avg_top.lerp(k_end, 0.34)
            nid = len(cascades['nodes'])
            cascades['nodes'].append({
                'id': nid, 'side': side, 'row': 'K', 'wRiser': 0.34,
                'pCanopy': [round(fk_pos.x, 4), round(fk_pos.y, 4), round(fk_pos.z, 4)],
            })
            for aid, _ in grp:
                cascades['segments'].append(['tab_fork', aid, nid, 'K', side])
            bf_ids.append((nid, fk_pos))

        avg_bf = (bf_ids[0][1] + bf_ids[1][1]) * 0.5
        k_main = avg_bf.lerp(k_end, 0.52)
        k_id = len(cascades['nodes'])
        cascades['nodes'].append({
            'id': k_id, 'side': side, 'row': 'K', 'wRiser': 0.68,
            'pCanopy': [round(k_main.x, 4), round(k_main.y, 4), round(k_main.z, 4)],
        })
        for nid, _ in bf_ids:
            cascades['segments'].append(['fork_fork', nid, k_id, 'K', side])
        cascades['segments'].append(['fork_riser', k_id, 'K', 'K', side])

    return anchors, cascades


def build_lines_mesh(anchors, cascades):
    """Génère le maillage 3D complet du suspentage ramifié (tresse Dyneema fine) pour l'export .glb."""
    bm = bmesh.new()
    riser_local = {
        (-1, 'A'): Vector((-0.22, 0.060, -4.90)),
        (-1, 'B'): Vector((-0.22, 0.020, -4.895)),
        (-1, 'C'): Vector((-0.22, -0.022, -4.90)),
        (-1, 'K'): Vector((-0.285, -0.010, -4.98)),
        (1, 'A'): Vector((0.22, 0.060, -4.90)),
        (1, 'B'): Vector((0.22, 0.020, -4.895)),
        (1, 'C'): Vector((0.22, -0.022, -4.90)),
        (1, 'K'): Vector((0.285, -0.010, -4.98)),
    }

    def add_tube(a, b, r=0.0032, seg=5):
        v = b - a
        L = v.length
        if L < 1e-4:
            return
        z_ax = v / L
        ref = Vector((1, 0, 0)) if abs(z_ax.x) < 0.85 else Vector((0, 1, 0))
        x_ax = z_ax.cross(ref).normalized()
        y_ax = z_ax.cross(x_ax).normalized()
        ra, rb = [], []
        for s in range(seg):
            ang = 2.0 * PI * s / seg
            off = (x_ax * math.cos(ang) + y_ax * math.sin(ang)) * r
            ra.append(bm.verts.new(a + off))
            rb.append(bm.verts.new(b + off))
        for s in range(seg):
            s2 = (s + 1) % seg
            try:
                f = bm.faces.new((ra[s], ra[s2], rb[s2], rb[s]))
                f.smooth = True
            except ValueError:
                pass

    for kind, src, dst, rname, side in cascades['segments']:
        if kind == 'tab_fork':
            pa = Vector(anchors[src]['p'])
            pb = Vector(cascades['nodes'][dst]['pCanopy'])
            add_tube(pa, pb, r=0.0024)
        elif kind == 'fork_fork':
            pa = Vector(cascades['nodes'][src]['pCanopy'])
            pb = Vector(cascades['nodes'][dst]['pCanopy'])
            add_tube(pa, pb, r=0.0032)
        elif kind == 'fork_riser':
            pa = Vector(cascades['nodes'][src]['pCanopy'])
            pb = riser_local[(side, rname)]
            add_tube(pa, pb, r=0.0040 if rname != 'K' else 0.0034)

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new('wing_lines_mesh')
    bm.to_mesh(me)
    nv, nf = len(bm.verts), len(bm.faces)
    bm.free()
    mat = blh.make_material('WingLineDyneema', '#232834', rough=0.55, metal=0.1)
    me.materials.append(mat)
    ob = bpy.data.objects.new('wing_lines_3d', me)
    bpy.context.collection.objects.link(ob)
    print('WING lines 3D : %d sommets, %d faces' % (nv, nf))
    return ob


def build_harness():
    """Sellette de speedriding split-legs détaillée : cuissardes indépendantes moussées, coque dorsale airbag,
    bretelles néoprène, boucles alu, élévateurs 3 branches A/B/C, maillons inox, trims et poignées de frein."""
    C = blh.Kit()
    C.mat('HrShell', '#1e232d', 0.68)
    C.mat('HrPad', '#2f3644', 0.76)
    C.mat('HrWeb', '#12151c', 0.82)
    C.mat('HrAccent', '#ff5514', 0.52)
    C.mat('HrBrake', '#ffb81c', 0.48)
    C.mat('HrAlu', '#d2dbe6', 0.26, 0.92)
    C.mat('HrAnod', '#e03a1e', 0.32, 0.85)

    # 1. Coque lombaire et airbag dorsal ergonomique multi-panneaux (épouse le bas du dos et les omoplates)
    C.box('HrShell', (0, -0.195, 0.96), (0.37, 0.13, 0.24), rot=(0.10, 0, 0), bevel=0.045, taper=(0.92, 0.88))
    C.box('HrShell', (0, -0.215, 1.19), (0.35, 0.15, 0.28), rot=(-0.05, 0, 0), bevel=0.05, taper=(0.86, 0.82))
    C.box('HrPad', (0, -0.165, 1.38), (0.29, 0.10, 0.18), rot=(-0.14, 0, 0), bevel=0.038, taper=(0.78, 0.75))
    # Nervures latérales orange speedriding + zip dorsal
    for sx in (-1, 1):
        C.beam('HrAccent', (sx * 0.172, -0.20, 0.88), (sx * 0.152, -0.22, 1.34), 0.014, 0.018, bevel=0.004)
        C.box('HrPad', (sx * 0.185, -0.09, 0.87), (0.055, 0.18, 0.15), rot=(0, sx * 0.12, sx * 0.18), bevel=0.02)
    C.beam('HrWeb', (0, -0.288, 0.90), (0, -0.268, 1.35), 0.016, 0.008)

    # 2. Ceinture ventrale + boucle automatique aluminium Cobra
    n_belt = 26
    for i in range(n_belt):
        a = 2.0 * PI * i / n_belt
        C.box('HrWeb', (math.cos(a) * 0.202, math.sin(a) * 0.138 - 0.01, 0.845),
              (0.062, 0.022, 0.052), rot=(0, 0, a + PI * 0.5), bevel=0.006)
    C.box('HrAlu', (0, 0.136, 0.845), (0.058, 0.020, 0.056), bevel=0.005)
    C.box('HrAnod', (-0.014, 0.145, 0.845), (0.012, 0.010, 0.032), bevel=0.002)
    C.box('HrAnod', (0.014, 0.145, 0.845), (0.012, 0.010, 0.032), bevel=0.002)

    # 3. Cuissardes indépendantes (split-legs) moussées + sangles sous-cutales + boucles alu
    for sx in (-1, 1):
        cx = sx * 0.122
        for i in range(16):
            a = 2.0 * PI * i / 16
            pad = 0.25 * PI < a < 1.35 * PI
            C.box('HrPad' if pad else 'HrWeb',
                  (cx + math.cos(a) * 0.088, math.sin(a) * 0.090, 0.615 + 0.018 * math.sin(a)),
                  (0.048, 0.026 if pad else 0.014, 0.068 if pad else 0.038),
                  rot=(0.08, 0, a + PI * 0.5), bevel=0.007)
        # Sangles de liaison cuissardes -> points d'ancrage bas de ceinture
        C.beam('HrWeb', (cx + sx * 0.05, 0.075, 0.64), (sx * 0.165, 0.095, 0.83), 0.028, 0.009, bevel=0.002)
        C.beam('HrWeb', (cx - sx * 0.03, -0.075, 0.63), (sx * 0.150, -0.145, 0.84), 0.028, 0.009, bevel=0.002)
        C.box('HrAlu', (sx * 0.148, 0.092, 0.74), (0.036, 0.014, 0.034), rot=(0, 0, sx * 0.2), bevel=0.003)

    # 4. Bretelles ergonomiques néoprène + sangle pectorale réglable
    for sx in (-1, 1):
        C.beam('HrPad', (sx * 0.158, 0.125, 0.87), (sx * 0.188, 0.105, 1.39), 0.044, 0.016, bevel=0.005)
        C.beam('HrWeb', (sx * 0.160, 0.132, 0.87), (sx * 0.190, 0.112, 1.39), 0.026, 0.008)
        C.beam('HrPad', (sx * 0.188, 0.105, 1.39), (sx * 0.172, -0.115, 1.43), 0.046, 0.018, bevel=0.006)
        C.beam('HrWeb', (sx * 0.172, -0.115, 1.43), (sx * 0.155, -0.195, 1.16), 0.030, 0.010, bevel=0.003)
    C.beam('HrWeb', (-0.182, 0.122, 1.24), (0.182, 0.122, 1.24), 0.028, 0.009)
    C.box('HrAlu', (0, 0.128, 1.24), (0.046, 0.016, 0.034), bevel=0.003)

    # 5. Mousquetons principaux anodisés rouges + élévateurs 3 branches (A, B, C) + maillons inox + poignées de frein
    for sx in (-1, 1):
        # Boucle d'accroche sellette + mousqueton automatique principal à hauteur d'épaule/clavicule
        base_r = Vector((sx * 0.188, 0.095, 1.39))
        C.box('HrAnod', (base_r.x, base_r.y, base_r.z + 0.02), (0.042, 0.016, 0.068), rot=(0, sx * 0.12, 0), bevel=0.005)

        # 3 branches d'élévateurs (A devant avec repère rouge/orange, B milieu, C arrière avec boucle de trim)
        top_a = Vector((sx * 0.220, 0.060, 1.825))
        top_b = Vector((sx * 0.220, 0.020, 1.830))
        top_c = Vector((sx * 0.220, -0.022, 1.822))
        C.beam('HrAccent', base_r + Vector((0, 0.012, 0.04)), top_a, 0.018, 0.006)
        C.beam('HrWeb', base_r + Vector((0, 0.0, 0.04)), top_b, 0.018, 0.006)
        C.beam('HrWeb', base_r + Vector((0, -0.012, 0.04)), top_c, 0.018, 0.006)
        # Boucle de trim sur l'élévateur C
        C.box('HrAlu', (sx * 0.208, -0.005, 1.63), (0.024, 0.014, 0.032), bevel=0.003)

        # 3 maillons rapides inox delta en haut des élévateurs
        for tp in (top_a, top_b, top_c):
            C.box('HrAlu', tp + Vector((0, 0, 0.018)), (0.024, 0.008, 0.034), bevel=0.003)

        # Poulie de frein et poignée ergonomique jaune/or (positionnée près des mains levées du skieur)
        pulley = top_c + Vector((sx * 0.016, -0.020, -0.045))
        C.cylx('HrAlu', pulley, 0.012, 0.010, seg=12)
        brk_grip = Vector((sx * 0.285, -0.010, 1.76))
        C.beam('HrBrake', pulley, brk_grip + Vector((0, 0, 0.05)), 0.005, seg=6, kind='cyl')
        C.cylx('HrBrake', brk_grip, 0.013, 0.095, seg=12)
        C.beam('HrWeb', brk_grip + Vector((-sx * 0.042, 0, 0)), pulley + Vector((0, 0, -0.02)), 0.010, 0.004)

        # Poulie basse d'accélérateur (speedbar) sur le côté de l'assise
        C.cylx('HrAlu', (sx * 0.195, 0.06, 0.80), 0.014, 0.012, seg=12)

    return C


def export_draco_glb(filepath, use_selection=False):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        use_selection=use_selection,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
        export_apply=False,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
        export_draco_color_quantization=10,
    )


def select_hierarchy(objs):
    bpy.ops.object.select_all(action='DESELECT')
    for root in objs:
        root.select_set(True)
        for ch in root.children_recursive:
            ch.select_set(True)
    if objs:
        bpy.context.view_layer.objects.active = objs[0]


def main():
    os.makedirs(OUT, exist_ok=True)
    os.makedirs(os.path.join(OUT, 'blend'), exist_ok=True)
    bpy.ops.wm.read_factory_settings(use_empty=True)

    canopy, anchors, cascades = build_canopy()
    lines_ob = build_lines_mesh(anchors, cascades)
    hr = build_harness().build('wing_harness')
    hr.location = (0, 0, 0)

    # Export séparé Draco : 1) Voile + suspentage complet 3D, 2) Sellette détaillée, 3) Pack combiné
    select_hierarchy([canopy, lines_ob])
    export_draco_glb(os.path.join(OUT, 'wing_canopy.glb'), use_selection=True)

    select_hierarchy([hr])
    export_draco_glb(os.path.join(OUT, 'wing_harness.glb'), use_selection=True)

    bpy.ops.object.select_all(action='DESELECT')
    export_draco_glb(os.path.join(OUT, 'wing_pack.glb'), use_selection=False)

    # Métadonnées complètes (compatibles ascendante + topologie ramifiée A/B/C/K pour Three.js)
    canopy_anchors_compat = [[a['p'][0], a['p'][1], a['p'][2], a['row'], a['id']] for a in anchors]
    meta = dict(
        span=SPAN,
        chord=CHORD,
        cells=CELLS,
        area_flat=round(SPAN * CHORD * 0.81, 2),
        area_proj=round(SPAN * CHORD * 0.69, 2),
        canopyAnchors=canopy_anchors_compat,
        rigging=dict(
            anchors=anchors,
            nodes=cascades['nodes'],
            segments=cascades['segments'],
            risersLeft=dict(A=[-0.22, 0.060, 1.84], B=[-0.22, 0.020, 1.845], C=[-0.22, -0.022, 1.84], K=[-0.285, -0.010, 1.76]),
            risersRight=dict(A=[0.22, 0.060, 1.84], B=[0.22, 0.020, 1.845], C=[0.22, -0.022, 1.84], K=[0.285, -0.010, 1.76]),
        ),
        harnessLeft=[-0.22, 0.02, 1.84],
        harnessRight=[0.22, 0.02, 1.84],
        lineLength=5.0,
    )
    with open(os.path.join(OUT, 'wing_meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f)

    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'blend', 'wing_pack.blend'))
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == 'MESH' for p in o.data.polygons)
    print('WING V12 Draco OK : %d triangles totaux, %d pattes d\'ancrage, %d segments de suspentes' %
          (tris, len(anchors), len(cascades['segments'])))

    if PREVIEW:
        os.makedirs(PREVIEW, exist_ok=True)
        canopy.location = (0, 0, 6.74)
        lines_ob.location = (0, 0, 6.74)
        blh.preview(os.path.join(PREVIEW, 'wing_front34.png'), (0, 0, 4.1), (-6.8, 7.6, 4.8), size=(1300, 950), lens=36, ground=True, color='VERTEX')
        blh.preview(os.path.join(PREVIEW, 'wing_top.png'), (0, 0, 6.74), (0.0, -0.2, 15.5), size=(1300, 800), lens=40, ground=False, color='VERTEX')
        canopy.location = (0, 0, 50)
        lines_ob.location = (0, 0, 50)
        blh.preview(os.path.join(PREVIEW, 'harness_34.png'), (0, 0, 1.22), (-1.45, 1.95, 1.75), size=(1000, 950), lens=48, ground=True, color='MATERIAL')
        blh.preview(os.path.join(PREVIEW, 'harness_back.png'), (0, 0, 1.18), (0.65, -2.15, 1.68), size=(1000, 950), lens=48, ground=True, color='MATERIAL')


main()
