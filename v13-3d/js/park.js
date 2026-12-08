// Terrain des 3 pistes + tracé du snowpark (V7).
// Aucun rendu ici : uniquement des hauteurs et des positions, donc testable avec Node.
import { clam, lerp, smooth, rnd, chance, pick, vn2, fbm2, rid2, h2 } from './maths.js';

export const MAP_SNOWPARK = 0, MAP_BIGAIR = 1, MAP_FREERIDE = 2, MAP_SLOPE = 3, MAP_STEEP = 4, MAP_CLIFF = 5;   // V11 : la piste 4 du menu est SLOPESTYLE ; l'ancienne Steep (4 km) reste dans le code, hors menu, en position 5

let MAP = MAP_SNOWPARK;
const STEEPISH = () => MAP === MAP_STEEP || MAP === MAP_CLIFF;      // V12 : MAP_CLIFF (5) = Vallée de Chamonix (LiDAR UHD 20 cm IGN)
const META = { jumps: null, rails: null, freeride: null, chamonix: null };
let _SLP = null, _CHAM = null;

function buildCham(ch) {
  if (!ch || !ch.meta || !ch.buf) return null;
  const m = ch.meta, c = m.corridor, v = m.valley, u = m.micro20;
  return {
    meta: m,
    cor: new Uint16Array(ch.buf, c.byteOffset, c.count),
    far: new Uint16Array(ch.buf, v.byteOffset, v.count),
    micro: new Int8Array(ch.buf, u.byteOffset, u.count),
  };
}
function sampleU16(arr, g, m, x, s) {
  const fx = clam((x - g.x0) / g.dx, 0, g.nx - 1.0001), fs = clam((s - g.s0) / g.ds, 0, g.ns - 1.0001);
  const ix = fx | 0, is_ = fs | 0, tx = fx - ix, ts = fs - is_;
  const r0 = is_ * g.nx + ix, r1 = r0 + g.nx;
  const u16 = lerp(lerp(arr[r0], arr[r0 + 1], tx), lerp(arr[r1], arr[r1 + 1], tx), ts);
  return m.zMin + (u16 / 65535.0) * m.zSpan;
}
function sampleMicro20(C, x, s) {
  const u = C.meta.micro20, N = u.size;
  const fx = (((x / u.step) % N) + N) % N, fs = (((s / u.step) % N) + N) % N;
  const i0 = fx | 0, j0 = fs | 0, i1 = (i0 + 1) % N, j1 = (j0 + 1) % N;
  const tx = fx - i0, ts = fs - j0;
  const a = lerp(C.micro[j0 * N + i0], C.micro[j0 * N + i1], tx);
  const b = lerp(C.micro[j1 * N + i0], C.micro[j1 * N + i1], tx);
  return (lerp(a, b, ts) / 127.0) * u.amp;
}
export function chamHeight(x, s, withMicro = true) {
  const C = _CHAM, m = C.meta, c = m.corridor;
  const ax = Math.abs(x);
  let y;
  if (ax <= c.x1 - 8) y = sampleU16(C.cor, c, m, x, s);
  else if (ax >= c.x1) y = sampleU16(C.far, m.valley, m, x, s);
  else {
    const w = smooth((ax - (c.x1 - 8)) / 8);
    y = lerp(sampleU16(C.cor, c, m, x, s), sampleU16(C.far, m.valley, m, x, s), w);
  }
  if (s > c.s1) y -= (s - c.s1) * 0.14;
  if (withMicro && ax < c.x1 && s > 24 && s < m.finishS - 20) {
    const wM = smooth((s - 24) / 20) * smooth((m.finishS - 20 - s) / 25) * (0.35 + 0.65 * smooth((ax - 14) / 18));
    y += sampleMicro20(C, x, s) * 0.14 * wM;
  }
  return y;
}

export function parkInit(meta) { Object.assign(META, meta); _SL = null; _SLP = null; _CHAM = buildCham(META.chamonix); }
export function parkSetMap(idx) { MAP = idx; _bandCache.clear(); _SL = null; }

export const PARK = {
  zones: 0, genS: 0,
  mods: [],    // sauts, falaises, pads de rails, couloirs lissés
  kicks: [],   // lèvres de kicks actives
  cliffs: [],  // barres rocheuses (freeride)
  rails: [],
  decks: [],   // V9 : tables à rails
  roads: [],   // V10 : routes de montagne de la map Steep (franchies par des « road gaps »)
  forests: [], // V9 : ceintures de forêt dense du freeride
  gates: [],   // zones de vitesse contrôlée (élan des kicks, sections rails)
  props: [],
  dirty: true,
};

/* ---------------- Relief de la montagne ---------------- */
export function baseY(s) {
  if (MAP === MAP_CLIFF && _CHAM) return chamHeight(0, s, false);
  if (STEEPISH()) return steepBaseY(s);
  if (MAP === MAP_BIGAIR) {
    // Élan raide puis pente régulière sous le gros saut.
    const cyc = 235.0;
    const u = ((s % cyc) + cyc) % cyc;
    const nCyc = Math.floor(s / cyc);
    const localDrop = u < 80 ? u * 0.445 : 80 * 0.445 + (u - 80) * 0.33;
    return -(nCyc * (80 * 0.445 + 155 * 0.33) + localDrop);
  }
  if (MAP === MAP_FREERIDE) {
    let drop;
    if (s <= 0) drop = 0.14 * s;
    else if (s < 28) drop = 0.14 * s + 0.25 * (s * s / 56);
    else drop = 0.14 * 28 + 0.25 * 14 + 0.385 * (s - 28);
    const w = smooth((s - 8) / 24) * (
      4.2 * Math.sin(s * 0.015 + 0.3)
      + 2.4 * Math.cos(s * 0.036 + 1.1)
      + 1.1 * Math.sin(s * 0.075)
      + 1.7 * Math.sin(s * 0.052 + 0.7)          // V9 : replats et ressauts
    );
    return -drop + w;
  }
  // Snowpark : pente régulière de 27 % (les sauts sont calculés dessus).
  if (s <= 0) return -0.06 * s;
  if (s < 32) return -(0.06 * s + 0.21 * (s * s / 64));
  return -(0.06 * 32 + 0.21 * 16 + 0.27 * (s - 32));
}

// V9 · Freeride : relief organique, large (±60 m skiables) : cuvette, crêtes et ravines à bruit déformé.
function freeSide(x, s) {
  const ax = Math.abs(x);
  const f = smooth((s - 6) / 30);
  const bowl = Math.min(20, Math.max(0, ax - 28) * Math.max(0, ax - 28) * 0.0105) * f;
  const warp = fbm2(x * 0.012 + 5.2, s * 0.010 - 2.4, 2) * 24;
  const ridges = fbm2((x + warp) * 0.020 + 2.3, s * 0.016 + 0.9, 4) * (2.4 + smooth((ax - 22) / 30) * 4.6);
  const rv = rid2((x + warp * 0.7) * 0.030 + 8.1, s * 0.0095 + 3.3, 2);
  const gully = -Math.pow(Math.max(0, rv - 0.52) / 0.48, 1.7) * 2.7 * smooth((ax - 7) / 14) * f;
  const pillow = vn2(x * 0.095 - 1.7, s * 0.085 + 4.2) * 0.52;
  const outer = ax > 64 ? Math.min(40, (ax - 64) * 0.26) : 0;
  return bowl + ridges + gully + pillow + outer + freeCliffH(x, s);
}

export function sideOffset(x, s) {
  if (MAP === MAP_CLIFF && _CHAM) return chamHeight(x, s, true) - chamHeight(0, s, false);
  const ax = Math.abs(x);
  if (MAP === MAP_FREERIDE) return freeSide(x, s);
  if (STEEPISH()) return steepSide(x, s);
  const hw = MAP === MAP_BIGAIR ? 22.8 : MAP === MAP_SLOPE ? SLOPE_HW : 21.4;
  const camber = MAP === MAP_BIGAIR ? 0 : smooth((s - 20) / 35) * Math.sin(s * 0.011 + 0.4) * clam(x, -21, 21) * 0.006;
  if (ax <= hw) return camber;
  const berm = 1.15 * smooth((ax - hw) / 4.5);
  if (ax <= hw + 4.5) return camber + berm;
  const t = ax - (hw + 4.5);
  let h = camber + berm;
  if (x < 0) h += t * 0.27 + Math.min(36, t * t * 0.002);
  else h += 1.8 * smooth(t / 12) - Math.max(0, t - 10) * 0.19;
  const n = Math.min(1, t / 12);
  h += n * (fbm2(x * 0.022, s * 0.022, 3) * (1.6 + t * 0.058) + vn2(x * 0.09, s * 0.09) * 0.4);
  return h;
}

function naturalPisteBumps(x, s) {
  if (s < 16 || MAP === MAP_BIGAIR || (MAP === MAP_CLIFF && _CHAM)) return 0;
  const ax = Math.abs(x);
  if (MAP === MAP_FREERIDE) {
    const f = smooth((s - 10) / 18);
    return f * (fbm2(x * 0.08 + 4.1, s * 0.055 + 2.1, 3) * 0.72 + vn2(x * 0.20, s * 0.16) * 0.26);
  }
  if (STEEPISH()) {                                   // bosses naturelles seulement en pleine nature : zones damées (kickers, rails, routes) lisses
    const wd = steepLayout().at(s).wd;
    if (wd < 0.01) return 0;
    const f = smooth((s - 10) / 18) * wd;
    return f * (fbm2(x * 0.08 + 4.1, s * 0.055 + 2.1, 3) * 0.72 + vn2(x * 0.20, s * 0.16) * 0.26);
  }
  // Snowpark damé : seuls les bords de piste restent un peu vivants.
  const ax0 = MAP === MAP_SLOPE ? 14.0 : 16.5;
  if (ax > ax0 + 7 || ax < ax0) return 0;
  const f = smooth((s - 16) / 20) * smooth((ax - ax0) / 4);
  return f * (fbm2(x * 0.065 + 3.1, s * 0.042 + 1.7, 3) * 0.22 + vn2(x * 0.19 + 11.4, s * 0.14 + 5.2) * 0.1);
}

/* ---------------- Échantillonnage des maillages Blender ---------------- */
// Sauts V7 : colonnes régulières en x, rangées irrégulières en s (plus serrées à la lèvre).
export function sampleJump(meta, lx, ls) {
  const rows = meta.sRows, n = rows.length;
  if (lx <= meta.xMin || lx >= meta.xMax || ls <= rows[0] || ls >= rows[n - 1]) return 0;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rows[mid] <= ls) lo = mid; else hi = mid; }
  const ts = (ls - rows[lo]) / (rows[hi] - rows[lo]);
  const fx = ((lx - meta.xMin) / (meta.xMax - meta.xMin)) * (meta.nx - 1);
  const i0 = clam(Math.floor(fx), 0, meta.nx - 2), tx = fx - i0;
  const H = meta.H, r0 = lo * meta.nx + i0, r1 = hi * meta.nx + i0;
  return lerp(lerp(H[r0], H[r0 + 1], tx), lerp(H[r1], H[r1 + 1], tx), ts);
}

// Falaises freeride (grille régulière exportée en V6).
function sampleGrid(meta, lx, ls, out) {
  if (lx < meta.xMin || lx > meta.xMax || ls < meta.sMin || ls > meta.sMax) return false;
  const fx = ((lx - meta.xMin) / (meta.xMax - meta.xMin)) * (meta.nx - 1);
  const fs = ((ls - meta.sMin) / (meta.sMax - meta.sMin)) * (meta.ns - 1);
  const i0 = clam(Math.floor(fx), 0, meta.nx - 2), j0 = clam(Math.floor(fs), 0, meta.ns - 2);
  const tx = fx - i0, ts = fs - j0;
  const r0 = j0 * meta.nx + i0, r1 = (j0 + 1) * meta.nx + i0;
  const H = meta.H, M = meta.M;
  out[0] = lerp(lerp(H[r0], H[r0 + 1], tx), lerp(H[r1], H[r1 + 1], tx), ts);
  out[1] = M ? lerp(lerp(M[r0], M[r0 + 1], tx), lerp(M[r1], M[r1 + 1], tx), ts) : (out[0] > 0.05 ? 1 : 0);
  return true;
}
const _g = [0, 0];

// Retourne [hauteur ajoutée, masque de lissage, recouvert par un maillage Blender]
function modEval(m, x, s) {
  if (m.k === 'jump') {
    const h = sampleJump(m.meta, x - m.cx, s - m.s0);
    return h > 0 ? [h, smooth(h / 0.15), 1] : null;
  }
  if (m.k === 'jumpT') {                       // V10 : table de road gap rendue par le terrain lui-même (la route est taillée dans son creux)
    const h = sampleJump(m.meta, x - m.cx, s - m.s0);
    return h > 0 ? [h, smooth(h / 0.15), 0] : null;
  }
  if (m.k === 'bcliff') {
    return sampleGrid(m.meta, x - m.cx, s - m.s0, _g) ? [_g[0], _g[1], _g[1] > 0.04 ? 1 : 0] : null;
  }
  if (m.k === 'jibPad') {
    const dx = Math.abs(x - m.cx);
    if (dx >= m.hw + m.wall) return null;
    const lat = dx <= m.hw ? 1 : (1 - smooth((dx - m.hw) / m.wall));
    const y = (m.base || 0) + (s <= m.sLip
      ? m.h * smooth((s - m.s0) / Math.max(0.1, m.sLip - m.s0)) * lat
      : m.h * (1 - smooth((s - m.sLip) / Math.max(0.1, m.s1 - m.sLip))) * lat);
    return [y, lat, 0];
  }
  if (m.k === 'flatLane') {
    const dx = Math.abs(x - m.cx);
    if (dx >= m.hw + 2.5) return null;
    return [0, dx <= m.hw ? 1 : (1 - smooth((dx - m.hw) / 2.5)), 0];
  }
  return null;
}

export function getTerrainHeight(x, z) {
  const s = -z;
  let y = baseY(s) + sideOffset(x, s), mask = 0, add = 0;
  const mods = PARK.mods;
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i];
    if (s < m.s0 || s > m.s1) continue;
    const r = modEval(m, x, s);
    if (!r) continue;
    if (r[0] > add) add = r[0];
    if (r[1] > mask) mask = r[1];
  }
  y += add;
  if (mask < 0.99) y += naturalPisteBumps(x, s) * (1 - mask);
  if (STEEPISH()) y = roadBlend(x, s, y, 0);
  return y;
}

// Grille de neige visible : enfoncée sous les maillages Blender (pas de scintillement entre les deux).
export function getBaseTerrainMeshHeight(x, s) {
  let y = baseY(s) + sideOffset(x, s), mask = 0, pad = 0, drop = 0;
  const mods = PARK.mods;
  for (let i = 0; i < mods.length; i++) {
    const m = mods[i];
    if (s < m.s0 || s > m.s1) continue;
    const r = modEval(m, x, s);
    if (!r) continue;
    if (r[2]) drop = Math.max(drop, 0.24 * smooth((r[0] - 0.14) / 0.36));
    else if (r[0] > pad) pad = r[0];
    if (r[1] > mask) mask = r[1];
  }
  y += pad - drop;
  if (mask < 0.99) y += naturalPisteBumps(x, s) * (1 - mask);
  if (STEEPISH()) y = roadBlend(x, s, y, 0.07);        // la neige visible passe sous le ruban d'asphalte
  return y;
}

export function getSlopePitch(x, z, yaw) {
  const dx = Math.sin(yaw) * 0.42, dz = -Math.cos(yaw) * 0.42;
  return Math.atan2(getTerrainHeight(x + dx, z + dz) - getTerrainHeight(x - dx, z - dz), 0.84);
}
export function getSlopeRoll(x, z, yaw) {
  const rx = Math.cos(yaw) * 0.42, rz = Math.sin(yaw) * 0.42;
  return Math.atan2(getTerrainHeight(x + rx, z + rz) - getTerrainHeight(x - rx, z - rz), 0.84);
}

/* =====================================================================
   V10 · MAP 3 « STEEP » : 4 km de descente organique, finish en bas.
   Tout est déterministe et décrit par un plan (steepLayout) : secteurs, pente, zones damées, routes, crêtes, barres rocheuses.
     - nature : poudreuse, forêts, barres rocheuses, embranchements (une crête rocheuse sépare un couloir gauche et un couloir droit) ;
     - kickers : large piste damée (0,27) avec plusieurs lignes côte à côte, sauts seulement ;
     - rails : large piste damée avec des rails seulement, lignes libres ;
     - road gaps : une table dont le creux est une route de montagne (taillée plate dans la pente), franchie en sautant.
   ===================================================================== */
export const STEEP_FINISH = 4000;
const STEEP_RUNOUT = 150, TB = 0.5;
let _SL = null;

// Section rails libres : rangées de [rail, position latérale] sur toute la largeur
const STEEP_RAIL_ROWS = [
  [['box_flat', -40], ['tube_fat', -18], ['round_down', 6], ['tube_kink', 30], ['box_step', 50]],
  [['rainbow', -48], ['box_kink', -24], ['tube_xl', 0], ['double_kink', 24], ['tube_down', 46]],
  [['tube_kink', -36], ['box_flat', -10], ['square_kink', 14], ['tube_fat', 38]],
  [['flat_down', -46], ['tube_down', -22], ['box_step', 2], ['rainbow', 26], ['box_kink', 49]],
  [['box_flat', -30], ['tube_xl', -4], ['double_kink', 22], ['tube_fat', 46]],
  [['tube_down', -44], ['round_down', -16], ['tube_kink', 10], ['box_flat', 36]],
];

export function steepLayout() {
  if (_SL) return _SL;
  const J = META.jumps || {}, RL = META.rails || [];
  const jl = (id) => { const j = J[id]; return j ? j.lead + j.sEnd + 5 : 110; };
  const railLen = (id) => { const r = RL.find((q) => q.id === id); return r ? r.ctrl[r.ctrl.length - 1][0] : 22; };
  const secs = [], spines = [], bandsX = [], roads = [];
  let s = 0;
  const add = (o) => { o.i = secs.length; o.s0 = s; s += o.len; o.s1 = s; secs.push(o); return o; };
  const wild = (name, len, m, o = {}) => add({ k: 'wild', name, len, m, wd: 1, ...o });
  const rowed = (k, name, rows) => {
    const o = add({ k, name, m: 0.27, wd: 0, rows, len: rows.reduce((a, r) => a + jl(r.id), 0) + 24 });
    o.rowS = []; let c = o.s0;
    for (const r of rows) { o.rowS.push(c); c += jl(r.id); }
    return o;
  };
  const cliff = (sec, side, pos, D, Lc) => bandsX.push({
    k: 7000 + bandsX.length, sc0: sec.s0 + sec.len * pos, D, L: Lc, fx: 0.05, thr: -0.75, gx: 999, gw: 0, sd: 11.3 * (bandsX.length + 1),
    xlo: side > 0 ? 14 : -FREE_HALF - 10, xhi: side > 0 ? FREE_HALF + 10 : -14, steep: true,
  });
  const spine = (sec, xc0, a, hw, H) => spines.push({ s0: sec.s0 + 55, s1: sec.s1 - 40, taper: 55, xc0, a, f: 0.021 + 0.006 * (sec.i % 3), ph: sec.s0 * 0.013, hw, H, seed: sec.i * 7.7 });
  const rail = () => {
    const o = add({ k: 'rails', name: 'RAILS LIBRES', m: 0.27, wd: 0, len: 0 });
    o.anchors = []; let c = o.s0 + 34;
    for (const row of STEEP_RAIL_ROWS) { o.anchors.push(c); c += Math.max(...row.map(([id]) => railLen(id))) + 15; }
    o.rowsR = STEEP_RAIL_ROWS; o.gateEnd = c - 8;
    o.len = c - o.s0 + 10; o.s1 = o.s0 + o.len; s = o.s1;
    return o;
  };

  if (MAP === MAP_CLIFF && _CHAM) {
    // V12 · 1.3 : Descente réelle de la Vallée de Chamonix basée sur le MNT IGN LiDAR HD 20 cm (Plan de l'Aiguille 2 629 m -> Les Pélerins 1 107 m).
    const cm = _CHAM.meta;
    for (const sc of cm.sectors) {
      const fz = cm.forestZones.filter((f) => f.s0 < sc.s1 && f.s1 > sc.s0).map((f) => ({
        xlo: f.xlo, xhi: f.xhi, a: Math.max(4, f.s0 - sc.s0), b: Math.max(4, sc.s1 - f.s1), paths: f.paths || 1,
      }));
      add({ k: 'wild', name: sc.name, len: sc.len, m: sc.m, wd: 1, runout: !!sc.runout, forest: fz });
    }
    for (const cf of cm.cliffs) {
      bandsX.push({
        k: 8000 + bandsX.length, sc0: cf.sc0, D: cf.D, L: cf.L, fx: 0.05, thr: -0.9, gx: 999, gw: 0, sd: 7.3 * (bandsX.length + 1),
        xlo: cf.xlo, xhi: cf.xhi, side: cf.side, steep: true, lidarBaked: true, name: cf.name,
      });
    }
  } else if (MAP === MAP_CLIFF) {
    // V11 · 4.1 : FALAISE EXTRÊME. Grande descente raide (≈ 1 500 m de dénivelé sur 3,1 km) : faces, couloirs encaissés, grandes barres rocheuses
    // (jusqu'à 38 m) en bout de pente, suivies d'un banc d'atterrissage presque plat : on peut les contourner par un couloir ou les franchir sous voile.
    const benchForest = [{ xlo: -56, xhi: -24, a: 70, b: 20, paths: 1 }, { xlo: 24, xhi: 56, a: 70, b: 20, paths: 1 }];
    wild('CRÊTE DE DÉPART', 170, 0.22);
    wild('GRANDE FACE', 340, 0.58, { bands: true, bandScale: 2.0 });
    const c1 = wild('COULOIR', 300, 0.75);
    spine(c1, -37, 7, 17, 13); spine(c1, 37, 7, 17, 13);
    wild('REPLAT', 140, 0.16, { forest: [{ xlo: -56, xhi: -30, a: 20, b: 20, paths: 1 }] });
    const b1 = wild('BARRE ROCHEUSE · 1', 270, 0.52);
    cliff(b1, 1, 0.9, 22, 85);
    wild('BANC D\'ATTERRISSAGE · 1', 260, 0.11, { forest: benchForest });
    wild('FACE EN LAMES', 320, 0.66, { bands: true, bandScale: 2.4 });
    const c2 = wild('COULOIR ÉTROIT', 290, 0.82);
    spine(c2, -31, 6, 15, 15); spine(c2, 31, 6, 15, 15);
    const b2 = wild('BARRE ROCHEUSE · 2', 280, 0.55);
    cliff(b2, -1, 0.9, 30, 100);
    wild('BANC D\'ATTERRISSAGE · 2', 280, 0.10, { forest: benchForest });
    const b3 = wild('GRANDE FALAISE', 320, 0.60);
    cliff(b3, 1, 0.9, 38, 120); cliff(b3, -1, 0.9, 38, 120);
    wild('ARRIVÉE', 240, 0.12, { forest: [{ xlo: -56, xhi: -30, a: 20, b: 20, paths: 1 }, { xlo: 30, xhi: 56, a: 20, b: 20, paths: 1 }] });
    wild('AIRE D\'ARRIVÉE', STEEP_RUNOUT, 0.08, { runout: true });
  } else {
  wild('DÉPART', 240, 0.30);
  wild('DESCENTE LIBRE', 360, 0.40, { bands: true, forest: [{ xlo: -54, xhi: -22, a: 140, b: 20, paths: 1 }] });
  const e1 = wild('EMBRANCHEMENT', 330, 0.43, { forest: [{ xlo: -56, xhi: -26, a: 60, b: 10, paths: 1 }] });
  spine(e1, -3, 9, 13, 9.5); cliff(e1, 1, 0.52, 11, 46);
  rowed('road', 'ROAD GAP 1', [{ id: 'table_l', lanes: [-28, 0, 28], road: true }]);
  wild('CLAIRIÈRE', 170, 0.34);
  rowed('kicks', 'KICKERS', [{ id: 'kick_s', lanes: [-44, -22, 0, 22, 44] }, { id: 'kick_m', lanes: [-36, -12, 12, 36] }, { id: 'kick_l', lanes: [-30, 0, 30] }]);
  wild('COULOIR RAIDE', 320, 0.56, { bands: true, forest: [{ xlo: 18, xhi: 56, a: 100, b: 20, paths: 1 }] });
  rail();
  wild('FORÊT', 220, 0.40, { forest: [{}] });
  const e2 = wild('EMBRANCHEMENT 2', 340, 0.46, { forest: [{ xlo: 26, xhi: 56, a: 60, b: 10, paths: 1 }] });
  spine(e2, 4, 10, 12, 10); cliff(e2, -1, 0.5, 12, 48);
  rowed('road', 'ROAD GAP 2', [{ id: 'table_xl', lanes: [-24, 24], road: true }]);
  wild('CLAIRIÈRE 2', 150, 0.36);
  rowed('kicks', 'KICKERS XXL', [{ id: 'table_m', lanes: [-34, 0, 34] }, { id: 'kick_l', lanes: [-26, 26] }]);
  wild('PENTE FINALE', 200, 0.52, { bands: true });
  rowed('road', 'ROAD GAP 3', [{ id: 'table_xl', lanes: [-20, 20], road: true }]);
  wild('ARRIVÉE', Math.max(120, STEEP_FINISH - s), 0.44, { forest: [{ xlo: -56, xhi: -30, a: 20, b: 20, paths: 1 }, { xlo: 30, xhi: 56, a: 20, b: 20, paths: 1 }] });
  wild('AIRE D\'ARRIVÉE', STEEP_RUNOUT, 0.10, { runout: true });
  }

  // routes : taillées dans le creux (plat) de chaque table, entre la lèvre et la face
  for (const sec of secs) {
    if (sec.k !== 'road') continue;
    const row = sec.rows[0], jm = J[row.id];
    if (!jm) continue;
    const s0j = sec.rowS[0] + jm.lead;
    const pitA = s0j + jm.sLip + 1.4, pitB = s0j + jm.sPocket + 0.1, fall = (pitB - pitA) > 14 ? 2.4 : 2.0;
    const hw = Math.min(5.6, (pitB - pitA) / 2 - fall), sc = (pitA + pitB) / 2;
    roads.push({ k: 'road', idx: roads.length, id: row.id, sc, hw, fall, h0: sampleJump(jm, 0, (jm.sLip + jm.sPocket) / 2), s0: sc - hw - fall - 3, s1: sc + hw + fall + 3, sec: sec.i, name: sec.name });
  }

  // tables de pente et de « nature » (1 = nature, 0 = piste damée), transitions de 50 m centrées sur chaque frontière
  const W = 25, n = Math.ceil((s + 20) / TB) + 2;
  const val = (ss, key) => {
    let i = 0;
    while (i < secs.length - 1 && ss >= secs[i].s1) i++;
    const A = secs[i];
    if (i === 0 && key === 'm' && ss < 40) return lerp(0.06, A.m, smooth(ss / 40));
    if (i > 0 && ss < A.s0 + W) return lerp(secs[i - 1][key], A[key], smooth((ss - (A.s0 - W)) / (2 * W)));
    if (i < secs.length - 1 && ss > A.s1 - W) return lerp(A[key], secs[i + 1][key], smooth((ss - (A.s1 - W)) / (2 * W)));
    return A[key];
  };
  const Y = new Float32Array(n), WD = new Float32Array(n), M = new Float32Array(n);
  for (let j = 0; j < n; j++) { M[j] = val(j * TB, 'm'); WD[j] = val(j * TB, 'wd'); }
  for (let j = 1; j < n; j++) Y[j] = Y[j - 1] - 0.5 * (M[j] + M[j - 1]) * TB;
  const _at = { m: 0, wd: 1 };
  _SL = {
    secs, spines, bandsX, roads, Y, WD, M, n, end: s, finishS: MAP === MAP_CLIFF ? (_CHAM ? _CHAM.meta.finishS : secs[secs.length - 1].s0) : STEEP_FINISH,
    idx(ss) { let i = 0; while (i < secs.length - 1 && ss >= secs[i].s1) i++; return i; },
    at(ss) { const f = clam(ss / TB, 0, n - 2), j = f | 0, t = f - j; _at.wd = lerp(WD[j], WD[j + 1], t); _at.m = lerp(M[j], M[j + 1], t); return _at; },
  };
  return _SL;
}

function steepBaseY(s) {
  if (s <= 0) return -0.06 * s;
  const L = steepLayout(), f = s / TB, j = Math.floor(f);
  if (j >= L.n - 1) return L.Y[L.n - 1] - L.M[L.n - 1] * (s - (L.n - 1) * TB);
  return lerp(L.Y[j], L.Y[j + 1], f - j);
}

// Crêtes rocheuses qui séparent deux couloirs (embranchements)
export function spineH(x, s) {
  const sp = steepLayout().spines;
  let h = 0;
  for (let i = 0; i < sp.length; i++) {
    const p = sp[i];
    if (s < p.s0 - 4 || s > p.s1 + 4) continue;
    const t = smooth((s - p.s0) / p.taper) * smooth((p.s1 - s) / p.taper);
    if (t <= 0) continue;
    const xc = p.xc0 + p.a * Math.sin((s - p.s0) * p.f + p.ph);
    const hw = p.hw * (0.78 + 0.22 * Math.sin((s - p.s0) * 0.019 + p.ph * 1.7));
    const d = Math.abs(x - xc) / hw;
    if (d >= 1) continue;
    const prof = 1 - Math.pow(d, 2.1);
    const knob = 0.78 + 0.22 * Math.sin((s - p.s0) * 0.043 + p.ph * 2.0) + 0.16 * vn2(x * 0.11 + p.seed, s * 0.07);
    h += p.H * t * prof * Math.max(0.35, knob) * (0.9 + 0.1 * vn2(x * 0.4 + p.seed, s * 0.3));
  }
  return h;
}

function steepSide(x, s) {
  const ax = Math.abs(x), wd = steepLayout().at(s).wd;
  const f = smooth((s - 6) / 30);
  const b0 = lerp(52, 28, wd);                                            // le bol commence plus loin sur la piste damée (large zone plate)
  const bowl = Math.min(20, Math.max(0, ax - b0) * Math.max(0, ax - b0) * lerp(0.024, 0.0105, wd)) * f;
  let nat = 0;
  if (wd > 0.002) {
    const warp = fbm2(x * 0.012 + 5.2, s * 0.010 - 2.4, 2) * 24;
    const ridges = fbm2((x + warp) * 0.020 + 2.3, s * 0.016 + 0.9, 4) * (2.4 + smooth((ax - 22) / 30) * 4.6);
    const rv = rid2((x + warp * 0.7) * 0.030 + 8.1, s * 0.0095 + 3.3, 2);
    const gully = -Math.pow(Math.max(0, rv - 0.52) / 0.48, 1.7) * 2.7 * smooth((ax - 7) / 14) * f;
    const pillow = vn2(x * 0.095 - 1.7, s * 0.085 + 4.2) * 0.52;
    nat = (ridges + gully + pillow) * wd;
  }
  const outer = ax > 64 ? Math.min(40, (ax - 64) * 0.26) : 0;
  return bowl + nat + outer + spineH(x, s) + freeCliffH(x, s);
}

// La route : une terrasse plate taillée en travers de toute la piste (talus en amont, remblai en aval)
function roadBlend(x, s, y, drop) {
  const rd = steepLayout().roads;
  for (let i = 0; i < rd.length; i++) {
    const r = rd[i], ds = Math.abs(s - r.sc);
    if (ds >= r.hw + r.fall) continue;
    const wx = 1 - smooth((Math.abs(x) - (FREE_HALF + 8)) / 8);
    if (wx <= 0) continue;
    const w = (ds <= r.hw ? 1 : 1 - smooth((ds - r.hw) / r.fall)) * wx;
    y += (steepBaseY(r.sc) + r.h0 - drop - y) * w;
  }
  return y;
}
export function roadNear(s, margin = 0) {
  const rd = steepLayout().roads;
  for (let i = 0; i < rd.length; i++) if (Math.abs(s - rd[i].sc) < rd[i].hw + rd[i].fall + margin) return rd[i];
  return null;
}
// Surface construite par l'homme (route, tables) : pas de coloration « roche » sur ses talus raides
export function builtAt(x, s) {
  if (!STEEPISH()) return false;
  if (roadNear(s, 1) && Math.abs(x) < FREE_HALF + 12) return true;
  for (const m of PARK.mods) if (m.k === 'jumpT' && s >= m.s0 && s <= m.s1 && Math.abs(x - m.cx) <= m.meta.ext + 1.5) return true;
  return false;
}
export function steepFinish() { return steepLayout().finishS; }
export function steepSectorAt(s) { const L = steepLayout(); return L.secs[L.idx(s)]; }

function buildSteepSector(sec) {
  const J = META.jumps || {};
  if (sec.k === 'kicks' || sec.k === 'road') {
    sec.rows.forEach((row, ri) => {
      const meta = J[row.id];
      if (!meta) return;
      const s0 = sec.rowS[ri] + meta.lead;
      let kick = null;
      for (const x of row.lanes) kick = addJump(x, s0, row.id, !!row.road);
      PARK.gates.push({ kind: 'kick', s0: sec.rowS[ri] - 6, s1: kick.sLip, rampS: kick.s0, v: meta.vLip });
    });
    if (sec.k === 'road') {
      const r = steepLayout().roads.find((q) => q.sec === sec.i);
      if (r) { PARK.roads.push(r); PARK.props.push({ k: 'road', road: r, s: r.sc, s1: r.s1 }); }
    }
  } else if (sec.k === 'rails') {
    sec.rowsR.forEach((row, ri) => { for (const [id, x] of row) addBlenderRail(x, sec.anchors[ri], id); });
    PARK.gates.push({ kind: 'rails', s0: sec.anchors[0] - 12, s1: sec.gateEnd, cap: RAIL_SPEED_CAP });
  } else {
    for (const e of sec.forest || []) {
      const opt = e.xlo === undefined ? null : { xlo: e.xlo, xhi: e.xhi, paths: e.paths || 1 };
      addForestBelt(sec.s0 + (e.a || 20), sec.s1 - (e.b || 20), opt);
    }
    if (sec.runout) PARK.props.push({ k: 'finish', s: steepLayout().finishS, s1: steepLayout().finishS + 70 });
  }
}

/* ---------------- Modules ---------------- */
export function addJump(cx, s0, id, asTerrain = false) {
  const meta = META.jumps && META.jumps[id];
  if (!meta) return null;
  const s1 = s0 + meta.sEnd;
  const kick = {
    cx, hw: meta.hw, s0: s0 + meta.sStart, sLip: s0 + meta.sLip, sKnuck: s0 + meta.sKnuck,
    sLandEnd: s0 + meta.sLandEnd, sEnd: s1, knollS1: s1, lipH: meta.lipH, lipSlope: meta.lipSlope,
    vLip: meta.vLip, popOk: meta.popOk, popPerfect: meta.popPerfect,
    size: meta.size, tag: meta.tag, isBigAir: meta.tag === 'XL' || meta.tag === 'TXL',
  };
  const m = {
    k: asTerrain ? 'jumpT' : 'jump', terrain: asTerrain, id, meta, cx, s0, s1, sKnuck: kick.sKnuck, hw: meta.hwLand,
    landL: meta.sLandEnd - meta.sKnuck, kicks: [kick],
  };
  PARK.kicks.push(kick);
  PARK.mods.push(m);
  PARK.props.push({ k: 'jumpMesh', mod: m, s0, s1 });
  return kick;
}

// V9 : grande table à rails. Renvoie les bornes du plateau (s, hauteur, demi-largeur) pour y poser les rails.
export function addDeck(cx, s0, id) {
  const meta = META.jumps && META.jumps[id];
  if (!meta || !meta.deck) return null;
  const s1 = s0 + meta.sEnd;
  const m = {
    k: 'jump', id, meta, cx, s0, s1, sKnuck: s0 + meta.sKnuck, hw: meta.hwLand, landL: 0, kicks: [],
    deck: { h: meta.deck.h, s0: s0 + meta.deck.s0, s1: s0 + meta.deck.s1, hw: meta.deck.hw },
  };
  PARK.mods.push(m);
  PARK.props.push({ k: 'jumpMesh', mod: m, s0, s1 });
  PARK.decks.push({ cx, ...m.deck, sEnd: s1, sStart: s0, id });
  return { ...m.deck, cx, sStart: s0, sEnd: s1 };
}

export function addBlenderCliff(cx, s0, cliffId) {
  const meta = META.freeride && META.freeride[cliffId];
  if (!meta) return s0 + 18;
  const s1 = s0 + meta.sMax;
  const m = { k: 'bcliff', id: cliffId, meta, cx, s0, s1, sLip: s0 + meta.sLip, hw: (meta.xMax - meta.xMin) * 0.5, dropH: meta.dropH, fin: !!meta.fin };
  PARK.mods.push(m);
  PARK.cliffs.push(m);
  PARK.props.push({ k: 'cliffMesh', mod: m, s0, s1 });
  return s1;
}

// lift = hauteur du plateau d'une table à rails sur lequel le rail est posé (V9) ; 0 = rail posé sur la piste
export function addBlenderRail(cx, s0, railId, lift = 0) {
  const list = META.rails || [];
  const sp = list.find((r) => r.id === railId);
  if (!sp) return s0 + 18;
  const ctrl = sp.ctrl;
  const sEnd = s0 + ctrl[ctrl.length - 1][0];
  if (!lift) PARK.mods.push({ k: 'flatLane', cx, hw: Math.max(2.2, sp.w + 1.4), s0: s0 - 8, s1: sEnd + 6 });
  const h0 = ctrl[0][1];
  const padH = sp.rideOn ? h0 : Math.max(0.45, h0 - 0.28);
  const padStart = s0 - (sp.rideOn ? 5.2 : 6.2), padLip = s0 - (sp.rideOn ? 0.15 : 1.2);
  PARK.mods.push({ k: 'jibPad', cx, hw: sp.isBox ? 1.55 : 1.65, wall: 1.6, s0: padStart, sLip: padLip, s1: padLip + 2.4, h: padH, base: lift });
  const pts = [];
  if (sp.rideOn) {
    const sr = s0 - 1.25;
    pts.push({ x: cx, y: baseY(sr) + sideOffset(cx, sr) + lift + padH * 0.85, z: -sr, s: sr });
  }
  for (let i = 0; i < ctrl.length; i++) {
    const ss = s0 + ctrl[i][0];
    pts.push({ x: cx, y: baseY(ss) + sideOffset(cx, ss) + lift + ctrl[i][1], z: -ss, s: ss });
  }
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    segs.push({ a, b, len, ux: dx / len, uy: dy / len, uz: dz / len, pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
  }
  PARK.rails.push({
    k: 'rail', id: sp.id, label: sp.label, isBox: sp.isBox, rideOn: sp.rideOn,
    cannon: sp.cannon, isWall: sp.isWall, w: sp.w, cx, s0: pts[0].s, sRef0: s0, s1: sEnd,
    lift, pts, segs,
  });
  return sEnd;
}

export function railSample(rail, s) {
  for (let i = 0; i < rail.segs.length; i++) {
    const sg = rail.segs[i];
    if (s >= sg.a.s && s <= sg.b.s) {
      const t = (s - sg.a.s) / Math.max(1e-4, sg.b.s - sg.a.s);
      return { seg: i, t, x: lerp(sg.a.x, sg.b.x, t), y: lerp(sg.a.y, sg.b.y, t), z: -s, pitch: sg.pitch, ux: sg.ux, uy: sg.uy, uz: sg.uz };
    }
  }
  return null;
}

/* ---------------- Tracé du snowpark : sections rails et sections kicks en alternance ---------------- */
export const PARK_SEQUENCE = ['railsA', 'kickS', 'deckA', 'railsB', 'kickM', 'deckB', 'railsC', 'tableM', 'deckC', 'railsD', 'kickL', 'railsE', 'tableL'];

// Chaque section rails = des rangées successives de [rail, position latérale] (ids : assets_v10/rails_meta.json).
const RAIL_SECTIONS = {
  railsA: { title: 'RAILS · ÉCHAUFFEMENT', rows: [[['box_flat', -8], ['tube_fat', 8]], [['tube_xl', 0]], [['box_kink', -8], ['round_down', 8]]] },
  railsB: { title: 'RAILS · STREET', rows: [[['square_kink', -9.5], ['tube_down', 0], ['double_kink', 9.5]], [['box_step', -5], ['tube_kink', 6]]] },
  railsC: { title: 'RAILS · TECHNIQUE', rows: [[['double_kink', -8], ['tube_fat', 8]], [['box_flat', -7], ['tube_xl', 7]], [['box_step', -6], ['flat_down', 6]]] },
  railsD: { title: 'RAILS · FLOW', rows: [[['rainbow', -8], ['tube_kink', 8]], [['round_down', -9], ['box_flat', 0], ['tube_down', 9]]] },
  railsE: { title: 'RAILS · FINALE', rows: [[['box_step', -8], ['tube_xl', 8]], [['tube_fat', 0]]] },
};
// Chaque section kicks = des sauts successifs ; "lanes" = lignes côte à côte de même taille.
// Les « table » sont des step-up : la lèvre est plus basse que la table, avec un creux entre les deux.
const KICK_SECTIONS = {
  kickS: { title: 'KICKS S', jumps: [{ id: 'kick_s', lanes: [-8.6, 8.6] }, { id: 'kick_s', lanes: [-8.6, 8.6] }] },
  kickM: { title: 'KICKS M', jumps: [{ id: 'kick_m', lanes: [-10.2, 10.2] }] },
  kickL: { title: 'GROS KICK L', jumps: [{ id: 'kick_l', lanes: [0] }] },
  tableM: { title: 'STEP-UP M', jumps: [{ id: 'table_m', lanes: [-10.3, 10.3] }] },
  tableL: { title: 'GROSSE TABLE L', jumps: [{ id: 'table_l', lanes: [0] }] },
};
// V9 · tables à rails : un grand plateau avec des rails posés dessus, puis un gros kicker enchaîné juste après.
// rails : [id, x (travers), décalage depuis le début du plateau] ; les boîtes d'entrée (ride-on) ont besoin d'au moins 6,5 m d'élan.
const DECK_SECTIONS = {
  deckA: { title: 'TABLE À RAILS · M', deck: 'deck_a', rails: [['box_flat', -3.7, 6.8], ['tube_fat', 3.7, 4.0]], then: { id: 'kick_l', lanes: [0] } },
  deckB: { title: 'TABLE À RAILS · L', deck: 'deck_b', rails: [['box_kink', -6.4, 4.0], ['tube_xl', 0, 3.5], ['tube_down', 6.4, 4.5]], then: { id: 'table_l', lanes: [0] } },
  deckC: { title: 'TABLE À RAILS · XL', deck: 'deck_c', rails: [['box_step', -7.6, 4.0], ['tube_kink', 0, 4.5], ['double_kink', 7.6, 5.0]], then: { id: 'kick_l', lanes: [0] } },
};
export const RAIL_SPEED_CAP = 10.0;   // V11 (était 15,5)

function buildRailSection(sStart, key) {
  const sec = RAIL_SECTIONS[key];
  let s = sStart + 9, end = s;
  for (const row of sec.rows) {
    let rowEnd = s;
    for (const [id, x] of row) rowEnd = Math.max(rowEnd, addBlenderRail(x, s, id));
    end = rowEnd;
    s = rowEnd + 15;
  }
  PARK.gates.push({ kind: 'rails', s0: sStart - 4, s1: end, cap: RAIL_SPEED_CAP });
  PARK.props.push({ k: 'banners', s: sStart + 2, s1: sStart + 46 });
  return end + 16;
}

function buildKickSection(sStart, key) {
  const sec = KICK_SECTIONS[key];
  let s = sStart, end = sStart;
  for (const j of sec.jumps) {
    const meta = META.jumps && META.jumps[j.id];
    if (!meta) return sStart + 90;
    const s0 = s + meta.lead;
    let kick = null;
    for (const x of j.lanes) kick = addJump(x, s0, j.id);
    PARK.gates.push({ kind: 'kick', s0: s - 6, s1: kick.sLip, rampS: kick.s0, v: meta.vLip });
    end = kick.sEnd;
    s = end + 5;
  }
  return end + 14;
}

function buildDeckSection(sStart, key) {
  const sec = DECK_SECTIONS[key];
  const dm = META.jumps && META.jumps[sec.deck];
  if (!dm) return sStart + 90;
  const s0 = sStart + dm.lead;
  const deck = addDeck(0, s0, sec.deck);
  for (const [id, x, off] of sec.rails) addBlenderRail(x, deck.s0 + off, id, deck.h);
  PARK.gates.push({ kind: 'rails', s0: sStart - 4, s1: deck.sEnd, cap: RAIL_SPEED_CAP });
  PARK.props.push({ k: 'banners', s: s0 - 10, s1: s0 + 60 });
  // gros kicker enchaîné juste derrière la table
  const jm = META.jumps && META.jumps[sec.then.id];
  if (!jm) return deck.sEnd + 20;
  const ks0 = deck.sEnd + 14 + 12;
  let kick = null;
  for (const x of sec.then.lanes) kick = addJump(x, ks0, sec.then.id);
  PARK.gates.push({ kind: 'kick', s0: deck.sEnd, s1: kick.sLip, rampS: kick.s0, v: jm.vLip });
  return kick.sEnd + 14;
}

/* =====================================================================
   V11 · MAP 4 « SLOPESTYLE CUP » : piste de slopestyle étroite, fluide et symétrique (inspirée de la dernière piste de Cork 7).
   Une suite de sections : rails (très gros rails + rails fins et longs, répartis symétriquement), tables jumelées (petit kicker à droite,
   gros kicker à gauche, MÊME knuckle), enchaînements kicker -> rail posé sur la réception, table à rails, finale XL et ligne d'arrivée.
   Le plan est calculé d'avance (mesure à blanc) : positions de chaque section, ligne d'arrivée, dénivelé.
   ===================================================================== */
export const SLOPE_HW = 17.6;           // demi-largeur du terrain damé (le snowpark : 21,4)
export const SLOPE_FENCE = 19.8;        // clôtures
export const SLOPE_ARCH = 18.4;         // demi-largeur de l'arche d'arrivée
const SLOPE_START = 40;
const SLOPE_RUNOUT = 190;
const SLOPE_SPECS = [
  { name: 'VILLAGE · ENTRÉE STREET', type: 'rails', rows: [[['tube_xl', -9.2], ['box_flat', 0], ['tube_ground', 9.2]], [['round_down', -6.8], ['tube_ground_kink', 7.2]]] },
  { name: 'KICK GAUCHE · TOIT & TUYAU DROITE', type: 'split', kick: { id: 'table_l', x: -8.4 }, pipe: { id: 'tube_ground', x: 5.8 }, roofX: 12.8 },
  { name: 'KICKER → RAIL · VILLAGE', type: 'k2r', lanes: [{ id: 'kick_m', x: -7.6, rail: 'tube_xl' }, { id: 'kick_s', x: 7.4, rail: 'tube_ground_kink' }] },
  { name: 'STREET · KICK GAUCHE & BALCONS DROITE', type: 'split', kick: { id: 'kick_l', x: -8.2 }, pipe: { id: 'tube_ground_kink', x: 5.2 }, roofX: 12.6 },
  { name: 'TABLE À RAILS · STREET', type: 'deck', key: 'deckB' },
  { name: 'KICKER → RAIL · M', type: 'k2r', lanes: [{ id: 'kick_m', x: -7.4, rail: 'tube_fat' }, { id: 'kick_m', x: 7.4, rail: 'tube_down' }] },
  { name: 'RAILS · PLACE DU VILLAGE', type: 'rails', rows: [[['square_kink', -9.8], ['tube_xl', 0], ['tube_ground', 9.8]], [['double_kink', -8.0], ['box_flat', 0], ['tube_ground_kink', 8.0]]] },
  { name: 'VILLAGE · GROS KICKS & TUYAUX NOIRS', type: 'split', kick: { id: 'table_l', x: -8.4 }, pipe: { id: 'tube_ground', x: 5.6 }, roofX: 12.8 },
  { name: 'STREET · RAILS DU BAS', type: 'rails', rows: [[['rainbow', -9.2], ['tube_fat', 0], ['tube_ground', 9.2]], [['flat_down', -7.5], ['tube_xl', 7.5]]] },
  { name: 'FINALE XL', type: 'single', a: { id: 'table_l', x: 0 } },
  { name: 'ARRIVÉE', type: 'finish' },
];

function slopeKick(live, cx, s0, id) {
  if (live) return addJump(cx, s0, id);
  const m = META.jumps[id];
  return { cx, hw: m.hw, s0: s0 + m.sStart, sLip: s0 + m.sLip, sKnuck: s0 + m.sKnuck, sLandEnd: s0 + m.sLandEnd, sEnd: s0 + m.sEnd, vLip: m.vLip };
}
function slopeGate(live, kick, id, cx) {
  const m = META.jumps[id];
  if (live) PARK.gates.push({ kind: 'kick', s0: kick.s0 - m.sStart - m.lead - 6, s1: kick.sLip, rampS: kick.s0, v: m.vLip, xLo: cx - m.hw - 1.6, xHi: cx + m.hw + 1.6 });
}

// Rail posé SUR le relief (réception d'un kicker) : sa hauteur suit la surface, physique et maillage.
export function addRailOnSurface(cx, s0, railId) {
  const sp = (META.rails || []).find((r) => r.id === railId);
  if (!sp) return s0 + 18;
  const ctrl = sp.ctrl, L = ctrl[ctrl.length - 1][0];
  const hAt = (d) => {
    for (let i = 0; i < ctrl.length - 1; i++) if (d <= ctrl[i + 1][0]) return lerp(ctrl[i][1], ctrl[i + 1][1], (d - ctrl[i][0]) / Math.max(1e-6, ctrl[i + 1][0] - ctrl[i][0]));
    return ctrl[ctrl.length - 1][1];
  };
  const pts = [];
  const n = Math.ceil(L / 1.0);
  for (let i = 0; i <= n; i++) {
    const d = Math.min(L, i * L / n), ss = s0 + d;
    pts.push({ x: cx, y: getTerrainHeight(cx, -ss) + hAt(d), z: -ss, s: ss });
  }
  const segs = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
    segs.push({ a, b, len, ux: dx / len, uy: dy / len, uz: dz / len, pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
  }
  PARK.rails.push({
    k: 'rail', id: sp.id, label: sp.label, isBox: sp.isBox, rideOn: false,
    cannon: false, isWall: false, w: sp.w, cx, s0: pts[0].s, sRef0: s0, s1: s0 + L,
    lift: 0, onSurface: true, pts, segs,
  });
  return s0 + L;
}

// Chalet street avec rampe d'accès + balcon/toit bas skiable (1,25 m) relié à un rail de sortie !
function addStreetRoofLine(live, cx, s0) {
  const roofH = 1.25, rampL = 6.0, roofL = 12.0;
  if (live) {
    PARK.props.push({ k: 'chalet_street', x: cx, s: s0, s1: s0 + rampL + roofL + 26, roofH, rampL, roofL });
    const pts = [];
    for (let i = 0; i <= 18; i++) {
      const d = i, h = d < rampL ? roofH * smooth(d / rampL) : roofH;
      const ss = s0 + d;
      pts.push({ x: cx, y: getTerrainHeight(cx, -ss) + h, z: -ss, s: ss });
    }
    const segs = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, len = Math.hypot(dx, dy, dz);
      segs.push({ a, b, len, ux: dx / len, uy: dy / len, uz: dz / len, pitch: Math.atan2(dy, Math.hypot(dx, dz)) });
    }
    PARK.rails.push({
      k: 'rail', id: 'street_roof', label: 'Toit & Balcon', isBox: true, rideOn: true,
      cannon: false, isWall: false, noMesh: true, w: 2.6, cx, s0: pts[0].s, sRef0: s0, s1: pts[pts.length - 1].s,
      lift: 0, pts, segs,
    });
    addBlenderRail(cx, s0 + rampL + roofL - 0.5, 'tube_down');
  }
  return s0 + rampL + roofL + 24;
}

// Construit (live = true) ou mesure (live = false) une section. Retourne la fin de la section.
function slopeBuild(sp, sStart, live) {
  const J = META.jumps;
  if (sp.type === 'rails') {
    let s = sStart + 9, end = s;
    for (const row of sp.rows) {
      let rowEnd = s;
      for (const [id, x] of row) {
        const r = (META.rails || []).find((q) => q.id === id);
        if (!r) continue;
        rowEnd = Math.max(rowEnd, live ? addBlenderRail(x, s, id) : s + r.ctrl[r.ctrl.length - 1][0]);
      }
      end = rowEnd; s = rowEnd + 15;
    }
    if (live) { PARK.gates.push({ kind: 'rails', s0: sStart - 4, s1: end, cap: RAIL_SPEED_CAP }); PARK.props.push({ k: 'banners', s: sStart + 2, s1: sStart + 46 }); }
    return end + 16;
  }
  if (sp.type === 'split') {
    const jm = J[sp.kick.id];
    const Sk = sStart + jm.lead + jm.sKnuck;
    const k = slopeKick(live, sp.kick.x, Sk - jm.sKnuck, sp.kick.id);
    slopeGate(live, k, sp.kick.id, sp.kick.x);
    const pipeMeta = (META.rails || []).find((q) => q.id === sp.pipe.id);
    const pS = sStart + 16;
    const pEnd = live ? addBlenderRail(sp.pipe.x, pS, sp.pipe.id) : pS + (pipeMeta ? pipeMeta.ctrl[pipeMeta.ctrl.length - 1][0] : 24);
    const rEnd = addStreetRoofLine(live, sp.roofX, pS + 6);
    if (live) {
      PARK.gates.push({ kind: 'rails', s0: pS - 4, s1: Math.max(pEnd, rEnd), cap: RAIL_SPEED_CAP, xLo: 2.0, xHi: SLOPE_HW });
      PARK.props.push({ k: 'banners', s: sStart + 8, s1: Sk - 30 });
    }
    return Math.max(k.sEnd, pEnd, rEnd) + 14;
  }
  if (sp.type === 'pair' || sp.type === 'single') {
    const items = sp.type === 'pair' ? [sp.a, sp.b] : [sp.a];
    const extra = 0;
    const Sk = Math.max(...items.map((it) => sStart + extra + J[it.id].lead + J[it.id].sKnuck));      // knuckle COMMUN : même abscisse pour les deux lignes
    let end = sStart;
    for (const it of items) {
      const k = slopeKick(live, it.x, Sk - J[it.id].sKnuck, it.id);
      slopeGate(live, k, it.id, it.x);
      end = Math.max(end, k.sEnd);
    }
    if (live) PARK.props.push({ k: 'banners', s: sStart + 8, s1: Sk - 30 });
    return end + 14;
  }
  if (sp.type === 'k2r') {
    const Sk = Math.max(...sp.lanes.map((l) => sStart + J[l.id].lead + J[l.id].sKnuck));
    let end = sStart;
    for (const l of sp.lanes) {
      const k = slopeKick(live, l.x, Sk - J[l.id].sKnuck, l.id);
      slopeGate(live, k, l.id, l.x);
      const r = (META.rails || []).find((q) => q.id === l.rail);
      const rEnd = live ? addRailOnSurface(l.x, k.sKnuck + 1.0, l.rail) : k.sKnuck + 1.0 + (r ? r.ctrl[r.ctrl.length - 1][0] : 20);
      end = Math.max(end, k.sEnd, rEnd);
    }
    if (live) PARK.props.push({ k: 'banners', s: sStart + 8, s1: Sk - 30 });
    return end + 16;
  }
  if (sp.type === 'deck') {
    const dm = J[sp.key === 'deckB' ? 'deck_b' : 'deck_a'], d = DECK_SECTIONS[sp.key], jm = J[d.then.id];
    if (live) return buildDeckSection(sStart, sp.key);
    const s0 = sStart + dm.lead, dEnd = s0 + dm.sEnd, ks0 = dEnd + 14 + 12;
    return ks0 + jm.sEnd + 14;
  }
  // arrivée : arche, ligne damier, aire d'arrivée
  if (live) PARK.props.push({ k: 'finish', s: sStart + 70, s1: sStart + 140, A: SLOPE_ARCH, W2: SLOPE_HW + 3 });
  return sStart + SLOPE_RUNOUT;
}

export function slopePlan() {
  if (_SLP) return _SLP;
  const secs = [];
  let s = SLOPE_START;
  SLOPE_SPECS.forEach((sp, i) => {
    const e = slopeBuild(sp, s, false);
    secs.push({ i, name: sp.name, type: sp.type, spec: sp, s0: s, s1: e });
    s = e;
  });
  const last = secs[secs.length - 1];
  _SLP = {
    secs, end: s, finishS: last.s0 + 70,
    at(ss) { for (let i = secs.length - 1; i >= 0; i--) if (ss >= secs[i].s0) return secs[i]; return secs[0]; },
  };
  return _SLP;
}
export function slopeFinish() { return slopePlan().finishS; }
export function slopeSectorAt(s) { return slopePlan().at(s); }

/* ---------------- Freeride V9 : barres rocheuses, crêtes, ceintures de forêt ---------------- */

/* ---------------- Freeride V10 : barres rocheuses INTÉGRÉES au relief ----------------
   Plus de gros blocs posés sur la pente : la falaise est une partie du terrain lui-même. Une barre = un replat qui monte doucement
   (l'épaule) jusqu'à une arête irrégulière, puis une paroi stratifiée presque verticale, puis un éboulis. Sa hauteur varie en
   continu le long de la barre : là où elle tombe à zéro il y a un couloir skiable. Position, hauteur, longueur et trou sont
   tirés au hasard (mais toujours pareil pour un même indice) : répartition naturelle, jamais deux barres identiques.         */
export const FREE_HALF = 58;   // demi-largeur skiable
const BAND_SP = 140;
const _bandCache = new Map();
function bandParams(k) {
  if (k < 1) return null;                                   // rien sur les 140 premiers mètres : départ facile
  let b = _bandCache.get(k);
  if (b !== undefined) return b;
  b = null;
  const kk = k + (MAP === MAP_STEEP ? 911 : MAP === MAP_CLIFF ? 2377 : 0);              // Steep : d'autres tirages que le freeride
  if (h2(kk, 21) < 0.84) {
    b = {
      k: kk, sc0: k * BAND_SP + 20 + h2(kk, 22) * 100,       // position de l'arête (distance le long de la pente)
      D: (2.6 + Math.pow(h2(kk, 23), 1.5) * 11.9) * (MAP === MAP_CLIFF ? 1.9 : 1),     // hauteur de paroi : 2,6 à 14,5 m (Falaise : jusqu'à ≈ 27 m)
      L: 34 + h2(kk, 24) * 52,                              // longueur de l'épaule en amont
      fx: 0.045 + h2(kk, 25) * 0.035,                        // fréquence des tronçons le long de la barre
      thr: -0.25 + h2(kk, 26) * 0.55,                        // seuil : plus il est haut, plus il y a de couloirs
      gx: (h2(kk, 31) - 0.5) * 90, gw: 9 + h2(kk, 32) * 8,   // couloir toujours ouvert (position, largeur)
      sd: h2(kk, 27) * 200,
    };
    if (STEEPISH()) {                                 // Steep : une barre n'existe que si toute sa longueur (épaule comprise) est en pleine nature autorisée
      const L = steepLayout();
      for (let ss = b.sc0 - b.L - 14; ss <= b.sc0 + 40; ss += 12) if (!L.secs[L.idx(ss)].bands) { b = null; break; }
    }
  }
  if (_bandCache.size > 400) _bandCache.clear();
  _bandCache.set(k, b);
  return b;
}
function terrace(u, n, tread = 0.55) {                       // marches : replat puis contremarche raide
  const v = u * n, i = Math.floor(v), f = smooth((v - i - tread) / (1 - tread));
  return Math.min(1, (i + f) / n);
}
export function bandD(b, x) {                                // hauteur de la paroi à la position x (0 = couloir)
  // tronçons : deux sinusoïdes de phases tirées au hasard + un bruit. Au moins un couloir (9 à 16 m) est TOUJOURS ouvert dans la zone jouable.
  const m = 0.5 * Math.sin(x * b.fx + b.sd) + 0.3 * Math.sin(x * b.fx * 2.37 + b.sd * 1.7) + 0.4 * fbm2(x * 0.02 + b.sd, b.k * 3.7, 2);
  let mask = smooth((m - b.thr) / 0.16);
  mask *= smooth((Math.abs(x - b.gx) - b.gw * 0.5) / 3.0);
  if (b.xlo !== undefined) mask *= smooth((x - b.xlo) / 5) * smooth((b.xhi - x) / 5);       // Steep : barre limitée à un côté de l'embranchement
  if (mask <= 0) return 0;
  return b.D * mask * (0.58 + 0.42 * (fbm2(x * 0.05 + b.sd * 2.0, b.k * 1.9, 2) * 0.8 + 0.5));
}
export function bandLip(b, x) {                              // arête : ondule et se casse
  if (b.lidarBaked) return b.sc0 + 4.5 * Math.sin(x * 0.08 + b.sc0 * 0.01) + 1.8 * Math.cos(x * 0.21);
  return b.sc0 + 14 * fbm2(x * 0.016 + b.sd * 3.0, b.k * 1.3, 2) + 1.5 * vn2(x * 0.31 + b.sd, b.k * 0.7);
}
function bandH(b, x, s) {
  const D = bandD(b, x);
  if (D < 0.04) return 0;
  const u = s - bandLip(b, x) + (h2(Math.floor(x / 1.3) + b.k * 131, 7) - 0.5) * 1.6 * smooth(D / 6);   // colonnes décalées : arête déchiquetée en blocs
  if (u <= -b.L) return 0;
  if (u <= 0) return D * Math.pow(1 + u / b.L, 1.35) * (1 + 0.04 * vn2(x * 0.2 + b.sd, s * 0.2));
  const w = Math.max(0.9, D * 0.085);
  if (u <= w) return D * (1 - terrace(u / w, Math.max(1, Math.round(D / 2.3))));
  const t = u - w;
  return t > 26 ? 0 : 0.2 * D * Math.exp(-t / 3.0) * (1 - smooth((t - 14) / 12));    // éboulis au pied
}
export function bandsNear(s, back = 30, ahead = 100) {
  const out = [];
  const k0 = Math.floor((s - back - 120) / BAND_SP), k1 = Math.floor((s + ahead) / BAND_SP);
  for (let k = k0; k <= k1; k++) { const b = bandParams(k); if (b) out.push(b); }
  if (STEEPISH()) for (const b of steepLayout().bandsX) if (b.sc0 > s - back - 120 && b.sc0 < s + ahead + 120) out.push(b);
  return out;
}
export function freeCliffH(x, s) {
  if ((MAP === MAP_CLIFF && _CHAM) || (MAP !== MAP_FREERIDE && !STEEPISH()) || s < 60) return 0;
  let h = 0;
  const k0 = Math.floor((s - 100) / BAND_SP), k1 = Math.floor((s + 125) / BAND_SP);
  for (let k = k0; k <= k1; k++) { const b = bandParams(k); if (b && s > b.sc0 - 40 - b.L && s < b.sc0 + 70) h += bandH(b, x, s); }
  if (STEEPISH()) for (const b of steepLayout().bandsX) if (s > b.sc0 - 40 - b.L && s < b.sc0 + 70) h += bandH(b, x, s);
  return h;
}
// Pierres posées au pied et sur l'arête des barres (instanciées par le jeu) : { x, s, scl, yaw, pick, lip }
export function cliffRockSpots(sMin, sMax) {
  const out = [];
  for (const b of bandsNear((sMin + sMax) / 2, (sMax - sMin) / 2 + 40, (sMax - sMin) / 2 + 40)) {
    for (let x = -FREE_HALF - 6; x <= FREE_HALF + 6; x += 4.2) {
      const D = bandD(b, x);
      if (D < 3.0) continue;
      const hh = Math.round(x * 3.1) + b.k * 977;
      const lip = bandLip(b, x), w = Math.max(0.9, D * 0.085);
      if (h2(hh, 41) < 0.60) {
        const s = lip + w + 1.4 + h2(hh, 42) * 6;
        if (s >= sMin && s <= sMax) out.push({ x: x + (h2(hh, 43) - 0.5) * 3, s, scl: 0.8 + D * 0.12 * h2(hh, 44) + h2(hh, 45) * 0.7, yaw: h2(hh, 46) * 6.283, pick: h2(hh, 47), lip: false });
      }
      if (h2(hh, 51) < 0.16) {
        const s = lip - 0.9 - h2(hh, 52) * 2.4;
        if (s >= sMin && s <= sMax) out.push({ x: x + (h2(hh, 53) - 0.5) * 2, s, scl: 0.7 + h2(hh, 54) * 0.8, yaw: h2(hh, 56) * 6.283, pick: h2(hh, 57), lip: true });
      }
    }
  }
  return out;
}
export function freeCliffEdge(x, s) {                        // juste avant l'arête d'une barre haute ? (Cliff Drop)
  for (const b of bandsNear(s, 10, 12)) {
    const D = bandD(b, x);
    if (D > 2.4 && s >= bandLip(b, x) - 4.0 && s <= bandLip(b, x) + 3.0) return { dropH: D, band: b };
  }
  return null;
}

// Ceinture de forêt dense : des arbres partout SAUF dans 2–3 laies skiables qui serpentent.
function addForestBelt(s0, s1, opt) {
  const xlo = opt ? opt.xlo : -FREE_HALF * 0.62, xhi = opt ? opt.xhi : FREE_HALF * 0.62;
  const nPaths = opt ? opt.paths : 2 + (chance(0.5) ? 1 : 0);
  const paths = [];
  for (let i = 0; i < nPaths; i++) {
    paths.push({
      x0: xlo + (i + rnd(0.1, 0.9)) * ((xhi - xlo) / nPaths),
      a: rnd(5, 11) * (opt ? 0.7 : 1), f: rnd(0.030, 0.052), ph: rnd(0, 6.28), w: rnd(9, 13),
    });
  }
  const fb = { s0, s1, density: 0.9, seed: rnd(0, 90), paths };
  if (opt) { fb.xlo = opt.xlo - 3; fb.xhi = opt.xhi + 3; }
  PARK.forests.push(fb);
}
export function forestDensity(x, s) {
  let d = 0;
  for (let i = 0; i < PARK.forests.length; i++) {
    const b = PARK.forests[i];
    if (s < b.s0 - 2 || s > b.s1 + 2) continue;
    const edge = smooth((s - b.s0) / 16) * smooth((b.s1 - s) / 16);
    let open = 1;
    for (const p of b.paths) {
      const px = p.x0 + p.a * Math.sin((s - b.s0) * p.f + p.ph);
      open = Math.min(open, smooth((Math.abs(x - px) - p.w * 0.5) / 3.2));
    }
    const clump = 0.62 + 0.38 * vn2(x * 0.07 + b.seed, s * 0.07);
    if (b.xlo !== undefined) open *= smooth((x - b.xlo) / 6) * smooth((b.xhi - x) / 6);       // ceinture limitée à un côté (Steep)
    d = Math.max(d, edge * open * clump * b.density);
  }
  return d;
}
export function inForest(s) {
  for (let i = 0; i < PARK.forests.length; i++) if (s >= PARK.forests[i].s0 && s <= PARK.forests[i].s1) return true;
  return false;
}

function freerideChapter(zIdx, sStart) {
  // V10 : les barres rocheuses ne sont plus placées ici (elles font partie du relief, voir freeCliffH). Les chapitres ne gèrent que les forêts.
  if (zIdx === 0) return sStart + rnd(150, 210);                          // départ dégagé
  if (zIdx % 2 === 1) {                                                    // forêt dense avec laies, rochers et arbres couchés
    const len = rnd(190, 270);
    addForestBelt(sStart + 10, sStart + 10 + len);
    return sStart + 10 + len + rnd(20, 50);
  }
  return sStart + rnd(160, 300);                                           // grande clairière : poudreuse et barres
}

function generateZone() {
  const zIdx = PARK.zones++;
  const sStart = PARK.genS;

  if (MAP === MAP_BIGAIR) {
    const cyc = 235.0, sBase = zIdx * cyc;
    const kick = addJump(0, sBase + 84.0, 'table_xl');
    if (kick) PARK.gates.push({ kind: 'kick', s0: sBase + 4, s1: kick.sLip, rampS: kick.s0, v: kick.vLip });
    PARK.props.push({ k: 'banners', s: sBase + 40, s1: sBase + 90 });
    PARK.props.push({ k: 'banners', s: sBase + 150, s1: sBase + 200 });
    PARK.props.push({ k: 'cannon', x: zIdx % 2 ? -24.0 : 24.0, s: sBase + 62, s1: sBase + 120 });
    if (zIdx > 0) PARK.props.push({ k: 'chalet', x: zIdx % 2 ? 27.5 : -27.5, s: sBase + 32, s1: sBase + 95 });
    PARK.genS = (zIdx + 1) * cyc;
    PARK.dirty = true;
    return;
  }

  if (MAP === MAP_FREERIDE) {
    PARK.genS = freerideChapter(zIdx, sStart);
    PARK.dirty = true;
    return;
  }

  if (MAP === MAP_SLOPE) {
    const sec = slopePlan().secs[zIdx];
    if (!sec) { PARK.genS = 1e9; return; }
    slopeBuild(sec.spec, sec.s0, true);
    if (sec.type !== 'finish') {
      // Village street enneigé : chalets des deux côtés de la piste
      PARK.props.push({ k: 'chalet', x: -23.6, s: sec.s0 + 18, s1: sec.s0 + 95 });
      PARK.props.push({ k: 'chalet', x: 23.6, s: sec.s0 + 34, s1: sec.s0 + 110 });
      if (zIdx % 2 === 1) PARK.props.push({ k: 'chalet', x: -24.2, s: sec.s0 + 58, s1: sec.s0 + 130 });
      if (zIdx % 3 === 2) PARK.props.push({ k: 'snowcat', x: -22.2, s: sec.s0 + 42, s1: sec.s0 + 90 });
    }
    PARK.genS = sec.s1;
    PARK.dirty = true;
    return;
  }

  if (STEEPISH()) {
    const sec = steepLayout().secs[zIdx];
    if (!sec) { PARK.genS = 1e9; return; }
    buildSteepSector(sec, zIdx);
    PARK.genS = sec.s1;
    PARK.dirty = true;
    return;
  }

  const key = PARK_SEQUENCE[zIdx % PARK_SEQUENCE.length];
  PARK.genS = key.startsWith('rails') ? buildRailSection(sStart, key) : key.startsWith('deck') ? buildDeckSection(sStart, key) : buildKickSection(sStart, key);
  const side = zIdx % 2 ? 1 : -1;
  if (zIdx % 3 === 1) PARK.props.push({ k: 'chalet', x: side * 26.0, s: sStart + 22, s1: sStart + 85 });
  if (zIdx % 3 === 2) PARK.props.push({ k: 'snowcat', x: side * 25.0, s: sStart + 32, s1: sStart + 85 });
  if (chance(0.72)) PARK.props.push({ k: 'cannon', x: -side * 23.4, s: sStart + rnd(10, 45), s1: sStart + 92 });
  PARK.dirty = true;
}

export function parkGenerateAhead(sMax) {
  let guard = 0;
  while (PARK.genS < sMax && guard++ < 12) generateZone();
}

export function parkReset() {
  PARK.zones = 0; PARK.genS = 0;
  PARK.mods.length = 0; PARK.kicks.length = 0; PARK.cliffs.length = 0;
  PARK.rails.length = 0; PARK.roads.length = 0; PARK.decks.length = 0; PARK.forests.length = 0; PARK.gates.length = 0; PARK.props.length = 0;
  PARK.dirty = true;
  if (MAP === MAP_SNOWPARK) {
    PARK.props.push({ k: 'gate', x: 0, s: 10, s1: 40, title: 'STOMPED  PRO  PARK' });
    PARK.props.push({ k: 'rbarch', x: 0, s: 33, s1: 70 });
    PARK.props.push({ k: 'chalet', x: -25.8, s: 30, s1: 85 });
    PARK.genS = 40;
  } else if (MAP === MAP_BIGAIR) {
    PARK.props.push({ k: 'gate', x: 0, s: 12, s1: 42, title: 'STOMPED  BIG  AIR' });
    PARK.props.push({ k: 'rbarch', x: 0, s: 52, s1: 90 });
    PARK.props.push({ k: 'chalet', x: -27.2, s: 52, s1: 110 });
    PARK.props.push({ k: 'snowcat', x: 26.8, s: 64, s1: 120 });
  } else if (MAP === MAP_SLOPE) {
    PARK.props.push({ k: 'gate', x: 0, s: 10, s1: 40, title: 'STOMPED  SLOPESTYLE  CUP' });
    PARK.props.push({ k: 'rbarch', x: 0, s: 33, s1: 70 });
    PARK.genS = SLOPE_START;
  } else if (MAP === MAP_CLIFF) {
    PARK.props.push({ k: 'gate', x: 0, s: 14, s1: 46, title: 'CHAMONIX · SPEEDRIDING' });
    PARK.genS = 0;
  } else if (MAP === MAP_STEEP) {
    PARK.props.push({ k: 'gate', x: 0, s: 14, s1: 46, title: 'STOMPED  STEEP  4 KM' });
    PARK.genS = 0;
  } else {
    PARK.genS = 38;
  }
  parkGenerateAhead(540);
}

export function parkCull(sMin) {
  const keep = (arr, field) => {
    let j = 0;
    for (let i = 0; i < arr.length; i++) if ((arr[i][field] || 0) > sMin) arr[j++] = arr[i];
    arr.length = j;
  };
  keep(PARK.mods, 's1'); keep(PARK.kicks, 'knollS1'); keep(PARK.cliffs, 's1');
  keep(PARK.rails, 's1'); keep(PARK.roads, 's1'); keep(PARK.decks, 'sEnd'); keep(PARK.forests, 's1'); keep(PARK.gates, 's1'); keep(PARK.props, 's1');
}

/* ---------------- Requêtes ---------------- */
// Le skieur est-il sur le maillage d'un saut ? (sa surface visible n'est pas creusée par les traces)
export function onJumpSurface(x, s) {
  for (const m of PARK.mods) {
    if (m.k === 'jump' && s >= m.s0 && s <= m.s1 && sampleJump(m.meta, x - m.cx, s - m.s0) > 0.002) return true;
  }
  return false;
}
export function kickerNearLip(s, x) {
  for (const k of PARK.kicks) {
    if (s >= k.s0 - 3 && s <= k.sLip + 1.2 && Math.abs(x - k.cx) <= k.hw + 1.1) return k;
  }
  return null;
}
export function knollBrowAt(x, s) {
  for (const m of PARK.mods) {
    if (m.k === 'jump' && !m.deck && Math.abs(x - m.cx) <= m.hw && s >= m.sKnuck - 4.5 && s <= m.sKnuck + 4.5) return m;
  }
  return null;
}
export function cliffEdgeAt(x, s) {
  if (MAP === MAP_FREERIDE || (MAP === MAP_CLIFF && _CHAM)) return freeCliffEdge(x, s);
  for (const c of PARK.cliffs) {
    if (c.fin) continue;
    if (Math.abs(x - c.cx) <= c.hw + 1.0 && s >= c.sLip - 3.5 && s <= c.s1 + 2.5) return c;
  }
  return null;
}
export function isTreeClear(x, s) {
  if (STEEPISH()) {
    const L = steepLayout();
    if (Math.abs(x) < FREE_HALF + 8 && L.at(s).wd < 0.97) return false;                      // piste damée : pas d'arbres
    if (spineH(x, s) > 0.35 || spineH(x, s + 4) > 1.2) return false;
    if (roadNear(s, 14) && Math.abs(x) < FREE_HALF + 16) return false;
    if (s > L.finishS - 40 && s < L.finishS + 110 && Math.abs(x) < FREE_HALF + 2) return false;       // l'arrivée reste dégagée
  } else if (MAP !== MAP_FREERIDE) return true;
  if (s < 32 && Math.abs(x) < 11) return false;
  // pas d'arbre sur l'épaule haute, la paroi ni l'éboulis des barres rocheuses (ni en haute montagne glaciaire > 1 980 m à Chamonix)
  if (MAP === MAP_CLIFF && _CHAM) {
    if (s < 1580) return false;
    const gLoc = Math.abs(chamHeight(x, s + 2, false) - chamHeight(x, s - 2, false)) / 4.0;
    if (gLoc > 0.78) return false;
  }
  if (freeCliffH(x, s) > 0.9 || freeCliffH(x, s - 7) > 3.0 || freeCliffH(x, s + 3) > 1.5) return false;
  return true;
}
// V9 : pente du terrain au pas de déplacement (rise/run) — sert à détecter un mur de roche
export function wallAhead(x0, z0, x1, z1, y0) {
  const gy = getTerrainHeight(x1, z1);
  const run = Math.hypot(x1 - x0, z1 - z0);
  return { gy, rise: gy - y0, steep: gy - y0 > 0.14 && (gy - y0) > 2.2 * run };
}
