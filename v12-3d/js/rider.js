// Skieur V8 : personnage baggy, tenue modulaire, skis de 4 formes, bâtons et toute l'animation.
//
// Fonctionnement :
//  1. selon la situation, on décrit une « pose cible » (bassin, buste, tête, skis, mains) ;
//  2. chaque valeur suit sa cible avec un ressort : mouvements souples, avec un peu d'élan ;
//  3. les réceptions ajoutent un tassement en cascade : genoux d'abord, puis buste, puis bras ;
//  4. le squelette du FBX est plié pour atteindre les skis et les mains (« cinématique inverse »).
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TAU, PI, clam, lerp, smooth, ease, wrapA } from './maths.js';
import { landingError } from './tricks.js';
import { getTerrainHeight } from './park.js';
import { col, paintJacketPanel, paintSleeve, paintPants, paintHelmet, LOGOS } from './outfit.js';

const MODEL_SCALE = 1.08;
const Y_OFF = 0.042;        // hauteur du personnage au-dessus de l'origine
const STANCE = 0.155;       // demi-écartement des gros skis

/* ---------------- Poses ---------------- */
const KEYS = ['hipX', 'hipY', 'hipZ', 'spP', 'spR', 'spT', 'hdP', 'hdY', 'hdR', 'shL', 'shR',
  'lx', 'ly', 'lz', 'lp', 'lyw', 'lr', 'rx', 'ry', 'rz', 'rp', 'ryw', 'rr',
  'hlx', 'hly', 'hlz', 'hrx', 'hry', 'hrz', 'poleBack', 'poleOut'];

// Posture de base « baggy » : genoux souples, bassin en retrait, bras bas et détendus.
const RIDE = {
  hipX: 0, hipY: 0.895, hipZ: 0.065, spP: 0.31, spR: 0, spT: 0, hdP: -0.20, hdY: 0, hdR: 0, shL: 0.06, shR: 0.06,
  lx: -STANCE, ly: 0, lz: 0.018, lp: 0, lyw: 0, lr: 0, rx: STANCE, ry: 0, rz: -0.018, rp: 0, ryw: 0, rr: 0,
  hlx: -0.43, hly: 0.86, hlz: -0.17, hrx: 0.43, hry: 0.86, hrz: -0.17, poleBack: 0.6, poleOut: 0.25,
};

const set = (p, o) => Object.assign(p, o);
// Miroir gauche/droite d'une pose (les figures désaxées sont écrites pour une vrille à droite)
function mirror(p) {
  const o = { ...p };
  p.hipX = -o.hipX; p.spR = -o.spR; p.spT = -o.spT; p.hdY = -o.hdY; p.hdR = -o.hdR;
  p.shL = o.shR; p.shR = o.shL;
  p.lx = -o.rx; p.ly = o.ry; p.lz = o.rz; p.lp = o.rp; p.lyw = -o.ryw; p.lr = -o.rr;
  p.rx = -o.lx; p.ry = o.ly; p.rz = o.lz; p.rp = o.lp; p.ryw = -o.lyw; p.rr = -o.lr;
  p.hlx = -o.hrx; p.hly = o.hry; p.hlz = o.hrz; p.hrx = -o.hlx; p.hry = o.hly; p.hrz = o.hlz;
}
// mélange la pose p vers les valeurs o avec le poids w
function mix(p, o, w) {
  if (w <= 0) return p;
  for (const k in o) p[k] += (o[k] - p[k]) * Math.min(1, w);
  return p;
}
const hands = (lx, ly, lz, rx, ry, rz) => ({ hlx: lx, hly: ly, hlz: lz, hrx: rx, hry: ry, hrz: rz });
const skiL = (x, y, z, p = 0, yw = 0, r = 0) => ({ lx: x, ly: y, lz: z, lp: p, lyw: yw, lr: r });
const skiR = (x, y, z, p = 0, yw = 0, r = 0) => ({ rx: x, ry: y, rz: z, rp: p, ryw: yw, rr: r });

// Grabs : posture du corps + point du ski que la main vient réellement tenir.
// Point : x travers, y au-dessus, z le long du ski (négatif = vers la spatule).
export const GRAB_POSES = {
  mute: {
    body: { hipY: 0.66, hipZ: 0.05, spP: 0.64, spT: -0.40, spR: 0.06, hdP: 0.08, ...skiL(-0.05, 0.34, -0.08, 0.16, -0.40, 0.18), ...skiR(0.0, 0.47, -0.14, 0.20, 0.46, -0.18), hrx: 0.62, hry: 1.14, hrz: 0.10 },
    hold: [['L', 'R', -0.062, 0.035, -0.27]],
  },
  safety: {
    body: { hipY: 0.65, hipZ: 0.07, spP: 0.52, spR: -0.20, ...skiL(-0.14, 0.43, -0.08, 0.12), ...skiR(0.15, 0.47, -0.08, 0.14), hlx: -0.62, hly: 1.18, hlz: -0.10 },
    hold: [['R', 'R', 0.068, 0.025, -0.02]],
  },
  nose: {
    body: { hipY: 0.70, hipZ: 0.04, spP: 0.88, hdP: -0.30, ...skiL(-0.15, 0.30, -0.12, 0.54), ...skiR(0.13, 0.37, -0.14, 0.60), hlx: -0.56, hly: 1.02, hlz: 0.24 },
    hold: [['R', 'R', 0.0, 0.05, -0.56]],
  },
  tail: {
    body: { hipY: 0.70, hipZ: 0.03, spP: 0.06, spR: -0.10, spT: 0.66, hdY: 0.34, hdP: -0.28, ...skiL(-0.15, 0.42, -0.02, -0.55), ...skiR(0.16, 0.48, -0.04, -0.60), hlx: -0.52, hly: 1.18, hlz: -0.30 },
    hold: [['R', 'R', 0.03, 0.045, 0.37]],
  },
  japan: {
    body: { hipY: 0.63, hipZ: 0.07, spP: 0.60, spR: 0.34, spT: -0.52, hdP: 0.08, ...skiL(-0.04, 0.44, 0.12, -0.55, -0.42, 0.48), ...skiR(0.11, 0.43, 0.07, -0.50, -0.30, 0.44), hrx: 0.58, hry: 1.14, hrz: -0.14 },
    hold: [['L', 'R', -0.02, 0.025, 0.05]],
  },
  blunt: {
    body: { hipY: 0.70, hipZ: 0.03, spP: -0.02, spR: 0.14, spT: -0.66, hdY: -0.40, hdP: -0.26, ...skiL(-0.13, 0.40, -0.01, -0.55), ...skiR(0.04, 0.49, -0.05, -0.60), hrx: 0.54, hry: 1.18, hrz: -0.24 },
    hold: [['L', 'R', -0.04, 0.045, 0.35]],
  },
  octo: {
    body: { hipY: 0.62, hipZ: 0.08, spP: 0.72, hdP: 0.02, ...skiL(-0.06, 0.46, -0.14, 0.22, -0.46, 0.1), ...skiR(0.06, 0.40, -0.10, 0.20, 0.46, -0.1) },
    hold: [['L', 'R', -0.06, 0.035, -0.28], ['R', 'L', 0.06, 0.035, -0.28]],
  },
};

// Styles « steeze » en l'air quand on ne touche à rien : un différent à chaque saut
const STYLES = [
  { name: 'Spread Eagle', pose: () => ({ hipY: 0.775, spP: 0.14, spR: 0.10, hdP: -0.02, ...skiL(-0.23, 0.25, 0.05, 0.12, -0.20, 0.26), ...skiR(0.22, 0.15, -0.08, -0.04, 0.18, -0.20), ...hands(-0.82, 1.18, -0.04, 0.80, 1.10, -0.12), poleOut: 0.95 }) },
  { name: 'X Cross', pose: () => ({ hipY: 0.80, spP: 0.18, hdP: 0.04, ...skiL(-0.035, 0.26, 0.02, 0.06, 0.62, 0.10), ...skiR(0.035, 0.23, -0.02, 0.04, -0.62, -0.10), ...hands(-0.52, 1.48, -0.12, 0.52, 1.44, -0.12), poleOut: 0.8 }) },
  { name: 'Tail Tweak', pose: () => ({ hipY: 0.72, spP: 0.02, spT: 0.26, hdP: -0.04, ...skiL(-0.15, 0.32, 0.12, -0.42, -0.10, 0.30), ...skiR(0.17, 0.36, 0.10, -0.46, 0.10, -0.30), ...hands(-0.60, 1.34, 0.08, 0.34, 0.58, -0.22), poleBack: 0.7 }) },
  { name: 'Liberty', pose: () => ({ hipY: 0.74, spP: 0.10, spR: -0.14, spT: -0.20, ...skiL(-0.15, 0.05, -0.16, 0.12), ...skiR(0.17, 0.44, 0.08, -0.24, 0.0, 0.24), ...hands(-0.76, 1.04, -0.22, 0.70, 1.32, 0.0) }) },
];
export const STYLE_NAMES = STYLES.map((x) => x.name);

function groundPose(p, R, c, time, ctx) {
  const carve = R.carve, ac = Math.abs(carve), s = Math.sign(carve) || 1;
  const breathe = Math.sin(time * 2.3);
  p.hipY += breathe * 0.007;
  p.hly += breathe * 0.016; p.hry -= breathe * 0.012;
  // Virage : bassin engagé vers l'intérieur, buste qui contre, main intérieure qui frôle la neige.
  p.hipX = carve * 0.19; p.hipY -= ac * 0.17; p.spR = -carve * 0.26; p.spT = carve * 0.28; p.spP += ac * 0.13;
  p.hdY = -carve * 0.20; p.hdR = carve * 0.15;
  const inside = [s * (0.43 + 0.20 * ac), lerp(0.86, 0.47, ac), lerp(-0.17, -0.06, ac)];
  const outside = [-s * (0.43 + 0.11 * ac), 0.86 + 0.22 * ac, -0.17 - 0.22 * ac];
  const [l, r] = s > 0 ? [outside, inside] : [inside, outside];
  set(p, hands(l[0], l[1], l[2], r[0], r[1], r[2]));
  p.lz -= Math.max(0, -carve) * 0.13; p.rz -= Math.max(0, carve) * 0.13;
  p.ly = Math.max(0, -carve) * 0.045; p.ry = Math.max(0, carve) * 0.045;
  p.lr = -carve * 0.18; p.rr = -carve * 0.18;
  // Freinage : skis en travers, poids sur l'arrière, bras ouverts
  mix(p, { hipY: 0.77, hipZ: 0.17, spP: 0.18, spT: -s * 0.42, hdY: s * 0.50, lyw: s * 0.85, ryw: s * 0.85, lr: -s * 0.2, rr: -s * 0.2, lx: -0.17, rx: 0.17, ...hands(-0.62, 1.02, -0.20, 0.62, 1.00, -0.20), poleOut: 0.7 }, c.brake);
  // Recherche de vitesse : mains posées sur les genoux
  mix(p, { hipY: 0.615, hipZ: 0.17, spP: 0.98, hdP: -0.68, shL: 0.26, shR: 0.26, lx: -0.17, rx: 0.17, poleBack: 1, poleOut: 0.05 }, R.tuck);
  // Nose butter : poids sur les spatules, buste penché, bras écartés devant, skis légèrement ouverts
  mix(p, { hipY: 0.70, hipZ: -0.16, spP: 0.60, hdP: -0.34, shL: 0.12, shR: 0.12, lx: -0.19, rx: 0.19, lp: -0.10, rp: -0.10, ...hands(-0.66, 1.05, -0.40, 0.66, 1.05, -0.40), poleOut: 0.8 }, smooth(R.butter || 0));
  // Armement du pop : on se ramasse, bras en arrière
  mix(p, { hipY: 0.575, hipZ: 0.16, spP: 0.76, hdP: -0.40, shL: 0.2, shR: 0.2, ...hands(-0.52, 0.58, 0.32, 0.52, 0.58, 0.32), poleBack: 0.95 }, smooth(R.preload));
  if (R.isSwitch) {
    // En switch : buste ouvert, regard par-dessus l'épaule vers le bas de la piste
    p.spT += 0.86; p.hdY += 0.90; p.spP -= 0.07; p.hdP += 0.06;
    if (R.tuck < 0.3) mix(p, hands(-0.50, 0.94, -0.24, 0.30, 0.98, 0.24), 0.75);
  }
  // Suspension indépendante des jambes sur le relief
  const rxW = Math.cos(R.yaw) * 0.22, rzW = Math.sin(R.yaw) * 0.22;
  const dLR = clam((getTerrainHeight(R.x - rxW, R.z - rzW) - getTerrainHeight(R.x + rxW, R.z + rzW)) * 0.55, -0.09, 0.09);
  p.ly += Math.max(0, dLR); p.ry += Math.max(0, -dLR);
  if (ctx.powder) { p.lp += 0.085; p.rp += 0.085; p.hipZ += 0.04; p.hly += 0.07; p.hry += 0.07; }
  const chatter = clam(R.speed / 26, 0, 1) * 0.014;
  p.lp += Math.sin(time * 24) * chatter; p.rp += Math.sin(time * 24 + 1.9) * chatter;
  // Allure freestyle fluide & détendue (style Burton, zéro côté robot rigide) : hanches, épaules et bras vivants
  const spd = clam(R.speed / 22, 0, 1), calm = (1 - R.tuck) * (1 - smooth(R.preload));
  p.lx -= 0.028 * spd; p.rx += 0.028 * spd;
  const flow = Math.sin(time * 3.1) * 0.11 * calm;
  const sway = Math.sin(time * 1.85) * 0.055 * calm;
  p.hlz += flow; p.hrz -= flow;
  p.hly += Math.sin(time * 2.6 + 1) * 0.065 * calm; p.hry += Math.sin(time * 2.15) * 0.065 * calm;
  p.hlx -= 0.045 * calm; p.hrx += 0.045 * calm;
  p.hipX += sway;
  p.hipY += Math.sin(time * 3.7) * 0.018 * calm;
  p.spR += -sway * 1.4;
  p.spT += Math.sin(time * 1.85 + 0.6) * 0.09 * calm;
  p.hdY -= Math.sin(time * 1.85 + 0.6) * 0.06 * calm;
  p.lr += Math.sin(time * 2.5) * 0.07 * calm; p.rr += Math.sin(time * 2.0 + 2) * 0.07 * calm;
  // Réception réussie : bras grands ouverts, tête haute
  mix(p, { hipY: 0.94, spP: 0.10, spR: 0, spT: 0, hdP: -0.04, ...hands(-0.84, 1.14, -0.12, 0.84, 1.18, -0.12), poleOut: 1, poleBack: 0.2 }, c.flourishW);
}

function airPose(p, R, time, ctx) {
  const orgA = Math.sin(time * 4.4 + R.air * 2.2), orgB = Math.cos(time * 3.3 - R.air * 1.9);
  const tRem = R.pred ? R.pred.t : 1.0;
  // En l'air, détendu : jambes un peu remontées, bras ouverts
  set(p, {
    hipY: 0.80, hipZ: 0.02, spP: 0.24, hdP: 0.0, ...skiL(-0.15, 0.16, 0.02, 0.11, -0.06), ...skiR(0.15, 0.13, -0.03, 0.07, 0.05),
    ...hands(-0.60, 1.10 + orgA * 0.05, -0.06, 0.58, 1.01 - orgA * 0.05, -0.16), poleBack: 0.45, poleOut: 0.55,
  });
  // V12 · voile de speedriding : suspendu aux élévateurs, mains actives sur les poignées de frein (s'abaissent en ressource / virage)
  if (R.wingOn) {
    const bL = R.wingBrkL || 0, bR = R.wingBrkR || 0;
    set(p, { hipY: 0.80, spP: 0.08, hdP: -0.05, ...skiL(-0.05, 0.05, 0.0, 0.0, 0.0), ...skiR(0.05, 0.05, 0.0, 0.0, 0.0), ...hands(-0.29, 1.76 - bL * 0.32 + orgA * 0.015, 0.02 + bL * 0.08, 0.29, 1.76 - bR * 0.32 - orgA * 0.015, 0.02 + bR * 0.08), poleBack: 0.0, poleOut: 0.1 });
  }
  // Extension du pop : le corps jaillit, bras vers le haut
  const ext = (R.popped ? 1 : 0.55) * (1 - smooth((R.air - 0.08) / 0.34));
  mix(p, { hipY: 1.02, hipZ: 0.0, spP: 0.03, hdP: -0.10, ly: 0.0, ry: 0.0, lp: -0.07, rp: -0.07, ...hands(-0.42, 1.46, -0.26, 0.42, 1.46, -0.26) }, ext);

  const setPhase = 1 - smooth((R.air - 0.06) / 0.24);
  const spinW = smooth(Math.abs(R.spinVel) / 3.2);
  const flipW = smooth(Math.abs(R.flipVel) / 3.0);
  const offW = R.offKind ? smooth(Math.abs(R.offVel) / 3.0) : 0;

  if (spinW > 0.001) {                                           // 360 / 540 / 720
    const d = Math.sign(R.spinVel);
    mix(p, {
      hipY: 0.745, spP: 0.40, spT: -d * 0.58, spR: d * 0.15, hdY: -d * 0.95, hdP: 0.15, shL: -d * 0.18, shR: d * 0.18,
      ...skiL(-0.11, 0.29 + orgB * 0.02, -d * 0.11, 0.15, -0.13), ...skiR(0.11, 0.23 - orgB * 0.02, d * 0.11, 0.09, 0.12),
      ...hands(-0.20 + d * 0.17, 1.00, -0.31, 0.20 + d * 0.17, 0.96, -0.31), poleBack: 0.75, poleOut: 0.1,
    }, spinW);
    // élan : les bras partent à l'opposé avant de lancer la vrille
    mix(p, { spT: d * 0.50, ...hands(-0.22 - d * 0.42, 1.10, -0.14 + d * 0.16, 0.22 - d * 0.42, 1.10, -0.14 - d * 0.16) }, setPhase * spinW * 0.85);
  }

  if (flipW > 0.001 && R.flipVel > 0) {                          // Backflip tendu
    const ph = (((R.airFlip % TAU) + TAU) % TAU) / TAU;
    const open = smooth((ph - 0.72) / 0.22);
    mix(p, {
      hipY: 0.965, hipZ: -0.09, spP: -0.44, hdP: -0.92, shL: -0.2, shR: -0.2,
      ...skiL(-0.135, 0.05, 0.14, -0.25), ...skiR(0.135, 0.11, 0.09, -0.20),
      ...hands(-0.58, 1.28 + orgA * 0.03, 0.10, 0.58, 1.26 - orgA * 0.03, 0.10), poleOut: 0.8,
    }, flipW);
    mix(p, { hdP: -1.0, spP: -0.30, ...hands(-0.34, 1.62, -0.06, 0.34, 1.62, -0.06) }, setPhase * flipW);
    mix(p, { hipY: 0.84, hipZ: 0.04, spP: 0.30, hdP: 0.22, ly: 0.16, ry: 0.14, lp: 0.08, rp: 0.08, lz: 0, rz: 0, ...hands(-0.52, 1.06, -0.30, 0.52, 1.06, -0.30) }, open * flipW);
  } else if (flipW > 0.001) {                                    // Frontflip groupé puis grande ouverture
    const ph = (((-R.airFlip % TAU) + TAU) % TAU) / TAU;
    const tuck = smooth(ph / 0.18) * (1 - smooth((ph - 0.62) / 0.28));
    mix(p, {
      hipY: 0.595, hipZ: 0.14, spP: 1.02, hdP: ph < 0.34 ? 0.42 : -0.52, shL: 0.28, shR: 0.28,
      ...skiL(-0.12, 0.47, -0.18, 0.35), ...skiR(0.12, 0.45, -0.16, 0.32), ...hands(-0.21, 0.70, -0.37, 0.21, 0.70, -0.37), poleBack: 0.9,
    }, tuck * flipW);
    mix(p, { spP: 0.0, hipY: 0.98, ...hands(-0.36, 1.58, -0.24, 0.36, 1.58, -0.24) }, setPhase * flipW);
  }

  if (offW > 0.001) {
    const ph = clam((R.off - R.offFrom) / R.offSpan, 0, 1);
    const mid = Math.sin(ph * PI), open = smooth((ph - 0.74) / 0.22);
    const left = R.offDir < 0;
    if (left) mirror(p);
    const kind = R.offKind === 'rodeo' ? 'cork' : R.offKind === 'misty' ? 'bio' : R.offKind;
    if (kind === 'cork') {                                  // Cork : épaule qui plonge, skis en ciseau, main qui cherche le ski
      mix(p, {
        hipY: 0.685, spP: 0.30 - mid * 0.22, spR: 0.30 * mid + 0.08, spT: -0.55, shR: 0.30 * mid, shL: -0.22 * mid,
        hdY: -0.90, hdP: ph < 0.62 ? -0.34 * mid : 0.28, hdR: 0.22 * mid,
        ...skiL(-0.08, 0.30 + 0.14 * mid + orgA * 0.02, -0.14, -0.10, -0.40 * mid, 0.26 * mid),
        ...skiR(0.15, 0.22 + 0.10 * mid - orgA * 0.02, 0.12, 0.24, 0.22 * mid, 0.18 * mid),
        ...hands(-0.62, 1.20 + orgB * 0.07, 0.10, 0.10, 0.56, -0.30), poleBack: 0.5, poleOut: 0.8,
      }, offW * (1 - open * 0.7));
      mix(p, { spT: 0.45, ...hands(-0.62, 1.22, 0.14, -0.10, 1.18, -0.30) }, setPhase * offW);
    } else if (kind === 'bio') {                            // Misty : épaule droite qui plonge vers l'avant, corps compact
      mix(p, {
        hipY: 0.615, hipZ: 0.10, spP: 0.90, spR: 0.28 * mid, spT: -0.58, shR: 0.30, shL: -0.12,
        hdY: -0.82, hdP: ph < 0.52 ? -0.46 * mid : 0.28, hdR: 0.22 * mid,
        ...skiL(-0.13, 0.46 * mid + 0.14, -0.19, 0.32, -0.18, 0.18), ...skiR(0.11, 0.36 * mid + 0.12, -0.05, 0.24, 0.22, 0.18),
        ...hands(-0.52, 1.04 + orgA * 0.06, -0.34, 0.16, 0.60, -0.31), poleBack: 0.7, poleOut: 0.5,
      }, offW * (1 - open * 0.72));
      mix(p, { spP: -0.05, ...hands(-0.34, 1.56, -0.05, 0.34, 1.50, 0.10) }, setPhase * offW);
    } else {                                                     // Flatspin grabé, corps couché
      mix(p, {
        hipY: 0.66, spP: 0.66, spR: -0.38, spT: -0.46, shL: -0.20, shR: 0.32, hdY: 0.80, hdP: -0.40, hdR: -0.28,
        ...skiL(-0.04, 0.50, -0.18, 0.28, -0.56, 0.24), ...skiR(0.08, 0.38, -0.08, 0.18, 0.48, -0.20),
        ...hands(-0.62, 1.18 + orgA * 0.05, 0.08, 0.0, 0.54, -0.34), poleOut: 0.8,
      }, offW * (1 - open));
    }
    if (left) mirror(p);
  }

  if (R.trickMode === 'lincoln' || Math.abs(R.rollVel) > 0.8) {  // Lincoln loop
    const side = Math.sin((((R.airRoll % TAU) + TAU) % TAU) / 2);
    mix(p, {
      hipY: 0.79, spP: 0.14, spR: -0.50 * side - 0.12, spT: 0.18 * side, shL: 0.26, shR: -0.24, hdR: -0.54 * side, hdY: 0.38 * side, hdP: -0.20 * side + 0.1,
      ...skiL(-0.14, 0.34, 0, 0, 0, -0.24), ...skiR(0.14, 0.30, 0, 0, 0, -0.24), ...hands(-0.40, 0.84, -0.14, 0.58, 1.26, -0.10),
    }, smooth(Math.abs(R.rollVel) / 3));
  }

  // Tweaks : les skis vivent pendant les rotations
  const rotW = Math.max(spinW, flipW, offW);
  if (rotW > 0.05) {
    p.lr += Math.sin(time * 5.2 + R.air * 3) * 0.13 * rotW; p.rr += Math.cos(time * 4.6 + R.air * 2) * 0.13 * rotW;
    p.lyw += Math.sin(time * 4.1) * 0.12 * rotW; p.ryw -= Math.sin(time * 4.4 + 1) * 0.12 * rotW;
    p.ly += (0.5 + 0.5 * Math.sin(time * 3.7)) * 0.07 * rotW;
  }
  // Pas de figure : un style libre, bien marqué
  const styleW = smooth((R.air - 0.2) / 0.32) * (1 - Math.max(rotW, smooth(Math.abs(R.rollVel) / 3))) * (R.grab ? 0 : 1) * (1 - ext);
  if (styleW > 0.01) {
    const st = STYLES[(R.styleId | 0) % STYLES.length].pose();
    mix(p, st, styleW);
    p.lr += Math.sin(time * 3.3) * 0.10 * styleW; p.rr += Math.sin(time * 3.9 + 1) * 0.10 * styleW;
    p.hly += orgA * 0.07 * styleW; p.hry -= orgB * 0.07 * styleW;
  }

  // Dès qu'une figure est engagée : position groupée, genoux vers le buste + balancier fluide des bras/buste (style baggy détendu)
  if (rotW > 0.02) {
    p.ly += 0.13 * rotW; p.ry += 0.11 * rotW; p.hipY -= 0.05 * rotW; p.spP += 0.10 * rotW;
    p.hly -= 0.06 * rotW; p.hry -= 0.06 * rotW;
  }
  if (R.air < 0.30) {
    const launch = Math.sin(clam(R.air / 0.30, 0, 1) * PI);
    p.hlz += 0.24 * launch; p.hrz += 0.24 * launch;
    p.hly += 0.18 * launch; p.hry += 0.18 * launch;
    p.hlx -= 0.14 * launch; p.hrx += 0.14 * launch;
    p.spP -= 0.14 * launch;
  }
  if (rotW > 0.04 && !R.grab) {
    const sw = Math.sin(R.air * 6.8);
    const whip = clam(R.spinVel * 0.055, -0.32, 0.32);
    const pitchSw = clam(R.flipVel * 0.05, -0.26, 0.26);
    p.hly += (0.14 * sw + Math.abs(whip) * 0.35) * rotW;
    p.hry += (-0.14 * sw + Math.abs(whip) * 0.35) * rotW;
    p.hlz += (pitchSw + whip * 0.6) * rotW;
    p.hrz += (pitchSw - whip * 0.6) * rotW;
    p.hlx -= 0.16 * rotW; p.hrx += 0.16 * rotW;
    p.shL += 0.18 * sw * rotW; p.shR -= 0.18 * sw * rotW;
  }
  // Les épaules amorcent chaque rotation environ 0,1 s avant les skis : décalage = vitesse × 0,1 s
  const leadYaw = clam((R.spinVel + (R.offKind ? R.offDir * R.offVel : 0)) * 0.10, -0.9, 0.9);
  p.spT -= leadYaw; p.hdY -= leadYaw * 0.65;
  const leadFlip = clam(R.flipVel * 0.10, -0.55, 0.55);
  p.spP -= leadFlip; p.hdP -= leadFlip * 0.7;
  // Regard : le haut du corps cherche la réception avant les skis (spotting)
  const spot = smooth((0.80 - tRem) / 0.45) * (R.air > 0.3 ? 1 : 0);
  if (spot > 0.01) {
    const e = landingError(R);
    const toLanding = clam(wrapA(e.heading - (R.launchedSwitch ? PI : 0)), -1.15, 1.15);
    p.hdY += toLanding * 0.75 * spot * (0.4 + 0.6 * Math.max(rotW, 0.3));
    p.hdP += 0.20 * spot;
  }

  // Préparation de la réception : jambes qui descendent chercher la neige, bras en avant pour l'équilibre
  const settled = 1 - Math.max(spinW, flipW, offW) * 0.75;
  const brace = R.air > 0.35 ? smooth((0.46 - tRem) / 0.30) * settled : 0;
  mix(p, {
    hipX: 0, hipY: 0.955, hipZ: 0.04, spP: 0.27, spR: 0, hdP: 0.16, ...skiL(-0.17, 0.015, 0, 0.02), ...skiR(0.17, 0.015, 0, 0.02),
    ...hands(-0.58, 1.03, -0.26, 0.58, 1.03, -0.26), poleBack: 0.5, poleOut: 0.55,
  }, brace);
  if (brace > 0.3) { p.spT *= 1 - brace * 0.7; p.hdY *= 1 - brace * 0.4; }
}

function railPose(p, R, time) {
  const side = R.railStyle === 'Boardslide' || R.railStyle === 'Lipslide';
  const press = R.railPress, bal = R.railBal;
  const hop = Math.sin(clam(R.swapT / 0.26, 0, 1) * PI) * 0.25;
  const wave = Math.sin(time * 5.8);
  set(p, {
    hipY: (side ? 0.775 : 0.83) + hop - Math.abs(press) * 0.07, hipZ: -press * 0.25 + 0.02, hipX: bal * 0.10,
    spP: side ? 0.28 : 0.30 + press * 0.32, spR: -bal * 0.28, spT: side ? Math.sign(R.railYawOff || 1) * 0.80 : R.isSwitch ? 0.72 : 0.12,
    hdY: side ? Math.sign(R.railYawOff || 1) * 0.60 : R.isSwitch ? 0.55 : 0, hdP: -0.18, shL: -bal * 0.2, shR: bal * 0.2,
    ...skiL(side ? -0.21 : -0.155, hop, -0.08, -press * 0.44, hop * 0.9, hop * 1.1), ...skiR(side ? 0.21 : 0.155, hop, 0.08, -press * 0.44, -hop * 0.9, -hop * 1.1),
    ...hands(-0.78, 1.20 + bal * 0.36 + wave * 0.06, -0.14 - wave * 0.05, 0.78, 1.20 - bal * 0.36 - wave * 0.06, -0.14 + wave * 0.05),
    poleBack: 0.3, poleOut: 1.0,
  });
  // un petit tweak de genou pendant le slide
  p.lr += wave * 0.05; p.rr -= wave * 0.05;
  p.hly += hop * 1.1; p.hry += hop * 1.1;
}

/* ---------------- Création ---------------- */
export function createRider({ scene, shadow, assets }) {
  const rig = {
    root: new THREE.Group(), holder: new THREE.Group(), loaded: false, fallback: null,
    skiL: new THREE.Group(), skiR: new THREE.Group(), poleL: new THREE.Group(), poleR: new THREE.Group(),
    bones: {}, restQ: {}, restModelQ: {}, axis: {}, len: {}, restHipY: 1.026, fbx: null, setIdx: -1, parts: {},
  };
  rig.root.rotation.order = 'YXZ';
  rig.holder.rotation.y = PI;
  rig.holder.position.y = Y_OFF;
  rig.holder.scale.setScalar(MODEL_SCALE);
  rig.root.add(rig.holder, rig.skiL, rig.skiR, rig.poleL, rig.poleR);
  scene.add(rig.root);

  const skiUni = { uFlex: { value: 0 }, uChatter: { value: 0 }, uTime: { value: 0 }, uRail: { value: 0 } };
  const clothUni = {
    uClothTime: { value: 0 }, uClothWind: { value: 0 }, uClothImpact: { value: 0 },
    // V10 anti-clipping : les deux skis comme deux capsules (extrémités dans l'espace objet du vêtement), le tissu est repoussé dehors
    uSkA: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uSkB: { value: [new THREE.Vector3(), new THREE.Vector3()] }, uSkR: { value: 0.0 },
  };

  function flexShader(mat) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, skiUni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uFlex; uniform float uChatter; uniform float uTime; uniform float uRail;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float az = max(0.0, abs(transformed.z) - 0.24);
  float bow = az * az * 0.44 * uFlex;
  // V9 : sur un rail le ski repose en son milieu, spatule et talon plongent un peu ; il vibre quand il frotte
  float railDroop = -az * az * 0.26 * uRail;
  float rattle = sin(uTime * 55.0 + transformed.z * 9.0) * uRail * 0.0045 * smoothstep(0.1, 0.6, az);
  transformed.y += bow + railDroop + rattle + sin(uTime * 34.0 + transformed.z * 7.5) * uChatter * az * 0.028;
}`);
    };
    return mat;
  }
  function clothShader(mat) {
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, clothUni);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uClothTime; uniform float uClothWind; uniform float uClothImpact; uniform vec3 uSkA[2]; uniform vec3 uSkB[2]; uniform float uSkR;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  vec3 pm = position;
  float legs = smoothstep(0.08, 0.26, pm.y) * (1.0 - smoothstep(0.72, 0.88, pm.y));
  float body = smoothstep(0.72, 0.84, pm.y) * (1.0 - smoothstep(1.22, 1.32, pm.y));
  float hem  = smoothstep(0.72, 0.78, pm.y) * (1.0 - smoothstep(0.90, 1.05, pm.y));
  float sleeves = smoothstep(0.16, 0.42, abs(pm.x)) * (1.0 - smoothstep(0.47, 0.54, abs(pm.x)));
  float fabric = legs * 1.15 + body * 1.05 + hem * 0.85 + sleeves * 1.25;
  float spd = 10.5 + uClothWind * 0.78;
  float wave = sin(pm.y * 19.0 - uClothTime * spd + pm.x * 13.0) * 0.58 + cos(pm.z * 22.0 + uClothTime * spd * 1.23 - pm.y * 11.0) * 0.42;
  float amp = clamp(0.006 + uClothWind * 0.00145, 0.006, 0.044) * fabric;
  transformed += normalize(normal) * (wave * amp + (hem + legs * 0.55) * abs(uClothImpact) * 0.042);
  transformed.y -= uClothImpact * (0.028 * body + 0.022 * legs);
  transformed.z -= amp * 0.65 + (hem + legs * 0.45) * clamp(uClothWind * 0.0015, 0.0, 0.042);
}`);
      // Touche légèrement cartoon / Grand Mountain : léger rim-light lumineux et contraste doux
      sh.fragmentShader = sh.fragmentShader.replace('#include <dithering_fragment>', `
{
  vec3 viewDir = normalize(vViewPosition);
  float rim = pow(1.0 - clamp(abs(dot(normalize(normal), viewDir)), 0.0, 1.0), 2.6);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * 1.06 + vec3(0.06, 0.08, 0.12), rim * 0.42);
}
#include <dithering_fragment>`);
      // V10 : le tissu ne traverse plus les skis (position groupée, grabs) : tout point à l'intérieur d'une capsule de ski est ramené à sa surface
      sh.vertexShader = sh.vertexShader.replace('#include <skinning_vertex>', `#include <skinning_vertex>
if (uSkR > 0.0) {
  for (int i = 0; i < 2; i++) {
    vec3 ab = uSkB[i] - uSkA[i];
    float tt = clamp(dot(transformed - uSkA[i], ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    vec3 cc = uSkA[i] + ab * tt;
    vec3 dd = transformed - cc;
    float ll = length(dd);
    if (ll < uSkR) transformed = cc + (ll > 1e-5 ? dd / ll : vec3(0.0, 1.0, 0.0)) * uSkR;
  }
}`);
    };
    return mat;
  }

  const RM = {
    sk: flexShader(new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.16 })),
    st: flexShader(new THREE.MeshStandardMaterial({ roughness: 0.26, metalness: 0.18 })),
    edge: flexShader(new THREE.MeshStandardMaterial({ color: 0xdce6f4, roughness: 0.14, metalness: 0.96 })),
    base: flexShader(new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.25, metalness: 0.06 })),
    dark: new THREE.MeshStandardMaterial({ color: 0x141822, roughness: 0.42, metalness: 0.35 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xc2ccd8, roughness: 0.20, metalness: 0.90 }),
    bindAccent: new THREE.MeshStandardMaterial({ roughness: 0.30, metalness: 0.25 }),
    po: new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.80 }),
  };
  const GEAR = {};   // matériaux des vêtements, recolorés selon la tenue

  function instance(proto, pickMaterial) {
    const g = new THREE.Group();
    if (!proto) return g;
    const copy = proto.clone(true);
    copy.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = shadow; o.receiveShadow = true;
      o.material = pickMaterial(o.material.name || '', o);
    });
    g.add(copy);
    return g;
  }
  let skiShape = 'park';
  function buildSki() {
    return instance((assets.skiProtos && assets.skiProtos[skiShape]) || assets.skiProto, (n, o) => {
      if (n === 'SkiTopsheet') return RM.sk;
      if (n === 'SkiAccent') return /Cup/.test(o.name) ? RM.bindAccent : RM.st;
      if (n === 'SkiBase') return RM.base;
      if (n === 'SkiEdge') return RM.edge;
      return n === 'BindMetal' ? RM.metal : RM.dark;
    });
  }
  const buildPole = () => instance(assets.poleProto, (n) => (n === 'PoleShaft' ? RM.po : n === 'PoleAccent' ? RM.bindAccent : RM.dark));

  function mount() {
    for (const [grp, make] of [[rig.skiL, buildSki], [rig.skiR, buildSki], [rig.poleL, buildPole], [rig.poleR, buildPole]]) {
      grp.clear();
      grp.add(make());
    }
  }

  // V9 : logos officiels (PNG transparents extraits de la photo Red Bull) : on repeint les textures dès qu'ils sont chargés
  if (typeof Image !== 'undefined' && typeof document !== 'undefined') {
    for (const [key, file] of [['redbull', 'redbull_logo'], ['bullL', 'redbull_bullL'], ['bullR', 'redbull_bullR'], ['sun', 'redbull_sun']]) {
      const im = new Image();
      im.onload = () => { LOGOS[key] = im; if (colours && rig.loaded) applySet(rig.setIdx, colours); };
      im.src = 'assets_v10/logos/' + file + '.png';
    }
  }

  let colours = null;
  const PARTS = ['Head', 'HairPuffs', 'HairPhones', 'RoundGlasses', 'Helmet', 'Beanie', 'BeaniePom', 'GogglesOn', 'GogglesUp'];
  const canvases = {};
  function paintTex(key, w, h, paint, o) {
    let e = canvases[key];
    if (!e) {
      const cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
      const tex = new THREE.CanvasTexture(cv);
      tex.flipY = false;                                  // même repère que les textures glTF
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.anisotropy = 4;
      if (tex.colorSpace !== undefined) tex.colorSpace = THREE.SRGBColorSpace;
      e = canvases[key] = { cv, tex };
    }
    paint(e.cv, o);
    e.tex.needsUpdate = true;
    return e.tex;
  }

  // Applique une tenue complète (voir js/outfit.js). Renvoie true si la forme des skis a changé.
  function applySet(idx, o) {
    colours = o;
    rig.setIdx = idx;
    const top = col(o.skis.top), acc = col(o.skis.accent);
    RM.sk.color.set(top); RM.st.color.set(acc); RM.bindAccent.color.set(acc); RM.po.color.set(acc);
    let shapeChanged = false;
    if (o.skis.shape !== skiShape) { skiShape = o.skis.shape; shapeChanged = true; mount(); }
    const isBoard = skiShape === 'board';
    rig.skiR.visible = !isBoard;
    rig.poleL.visible = !!o.poles && !isBoard; rig.poleR.visible = !!o.poles && !isBoard;
    if (!rig.loaded) return shapeChanged;
    const J = o.jacket, P = o.pants, H = o.head, G = o.goggles;
    const map = {
      Jacket: J.main, JacketAccent: J.accent, JacketHemB: J.hemB, Pants: P.main, PantsAccent: P.accent, PantsLower: P.lower, PantsLowerB: P.lowerB,
      Gloves: o.gloves.main, GlovesCuff: o.gloves.cuff, BootShell: o.boots.shell, BootAccent: o.boots.accent,
      HelmetAccent: H.accent, HelmetPad: H.pad, BeanieA: H.a, BeanieB: H.b, BeanieCuff: H.cuff,
      GoggleFrame: G.frame, GoggleLens: G.lens, GoggleStrap: G.strap,
    };
    for (const n in GEAR) if (map[n]) GEAR[n].color.set(col(map[n]));
    // matières peintes (bande de poitrine, pantalon, casque) : la couleur est dans la texture
    const withTex = { JacketPanel: paintTex('jacket', 1024, 512, paintJacketPanel, o), JacketSleeve: paintTex('sleeve', 512, 256, paintSleeve, o), Pants: paintTex('pants', 1024, 512, paintPants, o), HelmetShell: paintTex('helmet', 1024, 512, paintHelmet, o) };
    for (const n in withTex) if (GEAR[n]) { GEAR[n].map = withTex[n]; GEAR[n].color.set('#ffffff'); GEAR[n].needsUpdate = true; }
    const vis = (n, v) => { if (rig.parts[n]) rig.parts[n].visible = v; };
    vis('Helmet', H.type === 'helmet');
    vis('Beanie', H.type === 'beanie');
    vis('BeaniePom', H.type === 'beanie' && !!H.pom);
    vis('HairPuffs', H.type === 'none');
    vis('HairPhones', H.type === 'none');
    vis('GogglesOn', G.mode === 'on');
    vis('GogglesUp', G.mode === 'up');
    vis('RoundGlasses', G.mode === 'none');
    return shapeChanged;
  }

  function setup(root) {
    rig.fbx = root;
    rig.parts = {};
    root.traverse((o) => {
      if (o.isBone) rig.bones[o.name.replace(/^mixamorig:?/i, '')] = o;
      if (PARTS.includes(o.name) && !rig.parts[o.name]) rig.parts[o.name] = o;
      if (!o.isMesh) return;
      o.castShadow = shadow; o.receiveShadow = true; o.frustumCulled = false;
      const src = o.material, name = src.name || '';
      if (/^(Jacket|Pants)/.test(name) && !rig.clothMesh) rig.clothMesh = o;
      if (/^(Jacket|Pants|Gloves|Boot|Helmet|Beanie|Goggle)/.test(name)) {
        if (!GEAR[name]) {
          const rough = /^Boot/.test(name) ? 0.40 : /^HelmetPad/.test(name) ? 0.80 : /^Helmet/.test(name) ? 0.32 : /^Beanie/.test(name) ? 0.95 : /^GoggleLens/.test(name) ? 0.08 : /^Goggle/.test(name) ? 0.45 : 0.80;
          const metal = /^GoggleLens/.test(name) ? 0.88 : /^Goggle/.test(name) ? 0.2 : /^Helmet(Shell|Accent)/.test(name) ? 0.08 : 0.03;
          GEAR[name] = new THREE.MeshStandardMaterial({
            name, vertexColors: !!o.geometry.attributes.color, side: THREE.DoubleSide,
            roughness: rough, metalness: metal, envMapIntensity: /^GoggleLens/.test(name) ? 1.5 : 0.7,
          });
          if (/^(Jacket|Pants)/.test(name)) clothShader(GEAR[name]);
        }
        o.material = GEAR[name];
      } else {
        o.material = new THREE.MeshStandardMaterial({ map: src.map || null, normalMap: src.normalMap || null, roughness: 0.70, metalness: 0.05, envMapIntensity: 0.78 });
        if (src.map) src.map.anisotropy = 8;
      }
    });
    rig.holder.add(root);
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), pos = new THREE.Vector3(), scl = new THREE.Vector3();
    for (const [k, b] of Object.entries(rig.bones)) {
      rig.restQ[k] = b.quaternion.clone();
      m.multiplyMatrices(inv, b.matrixWorld).decompose(pos, q, scl);
      rig.restModelQ[k] = q.clone();
      if (k === 'Hips') rig.restHipY = pos.y;
    }
    const a = new THREE.Vector3(), c = new THREE.Vector3();
    for (const [from, to] of [['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot'],
      ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand']]) {
      a.setFromMatrixPosition(m.multiplyMatrices(inv, rig.bones[from].matrixWorld));
      c.setFromMatrixPosition(m.multiplyMatrices(inv, rig.bones[to].matrixWorld));
      rig.len[from] = a.distanceTo(c);
      rig.axis[from] = rig.bones[to].position.clone().normalize();
    }
    rig.loaded = true;
    if (colours) applySet(rig.setIdx, colours);
  }

  function buildFallback() {
    const g = new THREE.Group(), mat = new THREE.MeshStandardMaterial({ color: 0xf05228, roughness: 0.8 });
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.9, 6, 12), mat);
    body.position.y = 0.9; body.castShadow = shadow;
    g.add(body); rig.root.add(g); rig.fallback = g;
  }

  async function load(onProgress) {
    try {
      const gltf = await new Promise((res, rej) => new GLTFLoader().load('assets_v10/rider_v10.glb', res, onProgress, rej));
      setup(gltf.scene);
      return true;
    } catch (err) {
      console.warn('Personnage introuvable :', err);
      buildFallback();
      return false;
    }
  }

  /* ---------- Cinématique inverse ---------- */
  const invModel = new THREE.Matrix4(), rel = new THREE.Matrix4(), conv = new THREE.Matrix4();
  const vPos = new THREE.Vector3(), vScl = new THREE.Vector3(), vA = new THREE.Vector3(), vB = new THREE.Vector3();
  const qPar = new THREE.Quaternion(), qNat = new THREE.Quaternion(), qSwing = new THREE.Quaternion(), qDes = new THREE.Quaternion(), qTmp = new THREE.Quaternion();
  const eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const V = () => new THREE.Vector3();
  const hipJ = [V(), V()], ankle = [V(), V()], knee = [V(), V()], end = [V(), V()], shoulder = [V(), V()], hand = [V(), V()], elbow = [V(), V()];
  const pole = V(), ikD = V(), ikB = V(), kneeSk = [V(), V()], grabPt = V(), handSk = [V(), V()];

  function solveIK(A, B, L1, L2, bend, outMid, outEnd) {
    ikD.subVectors(B, A);
    let d = ikD.length();
    if (d < 1e-4) { ikD.set(0, -1, 0); d = 1; } else ikD.multiplyScalar(1 / d);
    const cd = clam(d, Math.abs(L1 - L2) + 0.005, L1 + L2 - 0.0015);
    const cosA = clam((L1 * L1 + cd * cd - L2 * L2) / (2 * L1 * cd), -1, 1);
    ikB.copy(bend).addScaledVector(ikD, -bend.dot(ikD));
    if (ikB.lengthSq() < 1e-5) ikB.set(0, 0, 1); else ikB.normalize();
    outMid.copy(A).addScaledVector(ikD, L1 * cosA).addScaledVector(ikB, L1 * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
    outEnd.copy(A).addScaledVector(ikD, cd);
  }
  function modelPose(bone, outPos, outQ) {
    bone.updateWorldMatrix(true, false);
    rel.multiplyMatrices(invModel, bone.matrixWorld).decompose(outPos, outQ, vScl);
  }
  function aim(name, target) {
    const b = rig.bones[name];
    modelPose(b.parent, vPos, qPar);
    modelPose(b, vPos, qDes);
    qNat.copy(qPar).multiply(rig.restQ[name]);
    vA.copy(rig.axis[name]).applyQuaternion(qNat).normalize();
    vB.subVectors(target, vPos);
    if (vB.lengthSq() < 1e-6) return;
    qSwing.setFromUnitVectors(vA, vB.normalize());
    qDes.copy(qSwing).multiply(qNat);
    b.quaternion.copy(qPar.invert()).multiply(qDes);
    b.updateMatrixWorld(true);
  }
  function orientFromRest(name, delta) {
    const b = rig.bones[name];
    modelPose(b.parent, vPos, qPar);
    qDes.copy(delta).multiply(rig.restModelQ[name]);
    b.quaternion.copy(qPar.invert()).multiply(qDes);
    b.updateMatrixWorld(true);
  }
  const toModel = (x, y, z, out) => out.set(-x / MODEL_SCALE, (y - Y_OFF) / MODEL_SCALE, -z / MODEL_SCALE);
  const toSkier = (v, out) => out.set(-v.x * MODEL_SCALE, v.y * MODEL_SCALE + Y_OFF, -v.z * MODEL_SCALE);

  /* ---------- État animé ---------- */
  const cur = { ...RIDE }, vel = Object.fromEntries(KEYS.map((k) => [k, 0]));
  const land = { legs: 0, legsV: 0, torso: 0, torsoV: 0, arms: 0, armsV: 0, sway: 0, swayV: 0 };
  const sec = { flex: 0, flexV: 0, slap: 0, slapV: 0, brake: 0, grab: 0, grabId: null, flourish: 0, flourishW: 0 };

  function reset() {
    set(cur, RIDE);
    for (const k of KEYS) vel[k] = 0;
    for (const k in land) land[k] = 0;
    set(sec, { flex: 0, flexV: 0, slap: 0, slapV: 0, brake: 0, grab: 0, grabId: null, flourish: 0, flourishW: 0 });
  }
  // réception : la violence de l'impact dose le tassement
  function onLand(impact, quality) {
    const sketch = quality === 'sketchy' ? 3.0 : 0;
    // V10 : amorti nettement plus visible : le corps s'écrase tout de suite (déplacement immédiat) puis remonte en rebondissant
    land.legs = Math.max(land.legs, clam(impact / 20, 0.12, 0.6));
    land.legsV += clam(impact * 2.7 + sketch, 7, 26);
    land.armsV += clam(impact * 1.1 + sketch, 3.5, 14);
    land.swayV += (Math.random() < 0.5 ? -1 : 1) * (1.4 + impact * 0.32);
    sec.flourish = quality === 'perfect' ? 1 : quality === 'clean' ? 0.5 : 0;
    sec.flexV += clam(impact * 1.7 + sketch * 0.8, 5.0, 19.0);   // V9 : gros impact = ski qui plie beaucoup
    sec.slapV += clam(impact * 0.95, 3.0, 9.0);
  }
  function bump(strength) { land.legsV += strength * 0.85; sec.flexV += strength * 0.6; }
  // V10 : coupe l'élan des ressorts de pose (sortie de butter : pas de dépassement ni de membres qui partent dans tous les sens)
  function resetPoseSprings() { for (const k of KEYS) vel[k] = 0; land.swayV = 0; land.torsoV = 0; land.armsV = 0; }
  function popImpulse() { land.legsV -= 3.2; sec.flexV -= 4.6; }

  function spring(o, x, v, target, w, z, dt) {
    o[v] += (w * w * (target - o[x]) - 2 * z * w * o[v]) * dt;
    o[x] += o[v] * dt;
  }

  // ctx : { menu, crash, powder, brake (0/1) }
  function update(dt, R, time, ctx) {
    spring(land, 'legs', 'legsV', 0, 8.6, 0.50, dt);                // V10 : un peu plus lent et plus souple (on voit l'amorti et la remontée)
    spring(land, 'torso', 'torsoV', land.legs, 8.0, 0.62, dt);
    spring(land, 'arms', 'armsV', land.legs, 7.0, 0.42, dt);
    spring(land, 'sway', 'swayV', 0, 9.0, 0.30, dt);
    land.legs = clam(land.legs, -0.3, 1.25);
    spring(sec, 'flex', 'flexV', 0, 7.6, 0.50, dt);
    spring(sec, 'slap', 'slapV', 0, 6.5, 0.52, dt);
    sec.brake += (ctx.brake - sec.brake) * ease(7, dt);
    sec.flourish = Math.max(0, sec.flourish - dt * 1.5);
    sec.flourishW = smooth(sec.flourish) * (1 - clam(land.legs * 1.7, 0, 1));

    const ground = R.mode === 'ground' && !ctx.menu && !ctx.crash;
    const air = R.mode === 'air' && !ctx.menu && !ctx.crash;
    const target = { ...RIDE };
    if (ctx.crash) {
      // corps mou : bras et jambes battent d'autant plus que le corps tourne vite, puis retombent au repos
      const A = clam((ctx.crashSpd || 0) / 7, 0.12, 1), ct = (ctx.crashT || 0) * 13, f = (ph) => Math.sin(ct + ph) * A;
      set(target, {
        hipY: 0.66, spP: 0.55 + 0.45 * f(0), spR: 0.5 * f(1.3), spT: 0.5 * f(2.1), hdP: 0.2 + 0.5 * f(0.7), hdR: 0.4 * f(3), hdY: 0.5 * f(4),
        ...skiL(-0.2 + 0.35 * f(0.3), 0.34 + 0.3 * f(1.1), -0.16 + 0.3 * f(2.2)), ...skiR(0.2 + 0.35 * f(1.9), 0.28 + 0.3 * f(0.2), -0.12 + 0.3 * f(3.3)),
        ...hands(-0.55 + 0.5 * f(0.5), 1.28 + 0.4 * f(1.7), -0.2 + 0.5 * f(2.9), 0.55 + 0.5 * f(3.7), 0.9 + 0.4 * f(0.9), -0.3 + 0.5 * f(1.2)),
      });
    } else if (ctx.menu) {
      const br = Math.sin(time * 1.9) * 0.014;
      set(target, { hipY: 0.955 + br, hipX: Math.sin(time * 0.8) * 0.03, spP: 0.12, hdP: -0.04, hdY: Math.sin(time * 0.55) * 0.3, ...hands(-0.40, 0.98 + br, -0.14, 0.40, 0.98 + br, -0.14), poleBack: 0.1 });
    } else if (ground) {
      groundPose(target, R, sec, time, ctx);
    } else if (air) {
      airPose(target, R, time, ctx);
    } else if (R.mode === 'rail') {
      railPose(target, R, time);
    }

    // les skis portent un petit écart de travers (avant et juste après la réception) : le buste, lui, regarde déjà la pente
    const skew = air ? R.jitYaw : ground ? (R.skew || 0) : 0;
    if (skew) { target.spT += skew * 0.9; target.hdY += skew * 0.6; }

    // grabs
    const gid = air && R.grab ? R.grab.id : null;
    if (gid) sec.grabId = gid;
    sec.grab += ((gid ? 1 : 0) - sec.grab) * ease(gid ? 13 : 9, dt);
    if (gid) {
      mix(target, GRAB_POSES[gid].body, 1);
      // plus on tient, plus on « tweake » : skis qui s'ouvrent, main libre qui s'envole
      const tw = smooth((R.grab.t || 0) / 0.7);
      const hold = GRAB_POSES[gid].hold;
      target.lr += 0.22 * tw; target.rr -= 0.22 * tw; target.lyw -= 0.10 * tw; target.ryw += 0.10 * tw; target.spR += 0.10 * tw;
      if (hold.length === 1) {
        if (hold[0][0] === 'L') { target.hry += 0.16 * tw; target.hrx += 0.12 * tw; } else { target.hly += 0.16 * tw; target.hlx -= 0.12 * tw; }
      }
    }
    if (air && Math.abs(R.shifty) > 0.02) {
      target.lyw += R.shifty * 0.95; target.ryw += R.shifty * 0.95; target.spT -= R.shifty * 0.65;
    }

    // bras entraînés par la torsion du buste
    if (!gid && Math.abs(target.spT) > 0.05 && R.tuck < 0.35) {
      const c = Math.cos(target.spT * 0.6), s = Math.sin(target.spT * 0.6);
      for (const side of ['hl', 'hr']) {
        const x = target[side + 'x'], z = target[side + 'z'];
        target[side + 'x'] = x * c + z * s; target[side + 'z'] = -x * s + z * c;
      }
    }

    // les valeurs suivent la cible avec des ressorts
    for (const k of KEYS) {
      const isHand = k[0] === 'h' && (k[1] === 'l' || k[1] === 'r');
      const isSki = (k[0] === 'l' || k[0] === 'r') && k.length <= 3;
      const w = isHand ? (air ? 11.5 : 12) : isSki ? (air ? 13 : 19) : air ? 11 : 13.5;
      const z = isHand ? 0.68 : isSki ? 0.92 : 0.82;
      vel[k] += (w * w * (target[k] - cur[k]) - 2 * z * w * vel[k]) * dt;
      cur[k] += vel[k] * dt;
    }

    // tassement de réception ajouté par-dessus la pose
    const p = { ...cur };
    const L = land.legs, T = land.torso, A = land.arms;
    p.hipY = Math.max(0.40, p.hipY - 0.62 * L);                    // V10 : amorti plus profond (0,44 -> 0,62)
    p.hipZ += 0.17 * L;
    p.spP += 1.05 * T;
    p.hdP += -0.46 * T + 0.20 * (L - T);
    p.shL += 0.24 * T; p.shR += 0.24 * T;
    p.lx -= 0.035 * Math.max(0, L); p.rx += 0.035 * Math.max(0, L);
    p.hly -= 0.34 * A; p.hry -= 0.34 * A;
    p.hlx -= 0.11 * A; p.hrx += 0.11 * A;
    p.hlz -= 0.13 * A; p.hrz -= 0.13 * A;
    // petit balancier des bras pour rattraper l'équilibre
    const sw = land.sway;
    p.hly += 0.16 * sw; p.hry -= 0.16 * sw; p.hlx -= 0.05 * sw; p.hrx -= 0.05 * sw; p.spR += 0.11 * sw; p.hdR -= 0.05 * sw;
    p.lp -= sec.slap * 0.11; p.rp -= sec.slap * 0.09;

    skiUni.uTime.value = time;
    const press = R.mode === 'rail' ? Math.abs(R.railPress) * 0.75 : 0;
    const carveFlex = ground ? Math.abs(R.carve) * 0.36 + Math.max(0, L) * 0.5 : 0;
    skiUni.uFlex.value = clam(sec.flex * 0.78 + press + carveFlex, -0.35, 1.9);
    skiUni.uRail.value = R.mode === 'rail' ? clam(0.55 + Math.abs(R.railPress) * 0.5, 0, 1) : 0;
    skiUni.uChatter.value = R.mode === 'rail' ? 0.35 : ground ? clam((R.speed / 24) * (0.28 + Math.abs(land.legsV) * 0.1 + R.skid * 0.65), 0, 1.4) : 0.04;
    clothUni.uClothTime.value = time;
    clothUni.uClothWind.value = ctx.menu ? 2.5 : clam(air ? Math.hypot(R.vx, R.vy, R.vz) : R.speed, 0, 32);
    clothUni.uClothImpact.value = clam(A, -0.4, 1.2);

    apply(p, R, air, ground);
    updateSkiCapsules();
  }

  const _skv = new THREE.Vector3(), _skS = new THREE.Vector3();
  function updateSkiCapsules() {
    const m = rig.clothMesh;
    if (!m) return;
    rig.root.updateMatrixWorld(true);
    _skS.setFromMatrixScale(m.matrixWorld);
    const sc = Math.max(1e-4, _skS.x);
    [rig.skiL, rig.skiR].forEach((sk, i) => {
      for (const [z, arr] of [[0.80, clothUni.uSkA.value], [-0.80, clothUni.uSkB.value]]) {
        _skv.set(0, 0.045, z).applyMatrix4(sk.matrixWorld);
        m.worldToLocal(_skv);
        arr[i].copy(_skv);
      }
    });
    clothUni.uSkR.value = 0.098 / sc;                      // rayon de la capsule (m) converti dans l'espace du maillage
  }

  function apply(p, R, air, ground) {
    const isBoard = skiShape === 'board';
    rig.skiR.visible = !isBoard;
    if (isBoard) {
      rig.skiL.position.set(0, (p.ly + p.ry) * 0.5, (p.lz + p.rz) * 0.5);
      rig.skiL.rotation.set((p.lp + p.rp) * 0.5, (p.lyw + p.ryw) * 0.5, (p.lr + p.rr) * 0.5, 'YXZ');
    } else {
      rig.skiL.position.set(p.lx, p.ly, p.lz); rig.skiL.rotation.set(p.lp, p.lyw, p.lr, 'YXZ');
      rig.skiR.position.set(p.rx, p.ry, p.rz); rig.skiR.rotation.set(p.rp, p.ryw, p.rr, 'YXZ');
    }
    rig.skiL.updateMatrix(); rig.skiR.updateMatrix();
    handSk[0].set(p.hlx, p.hly, p.hlz); handSk[1].set(p.hrx, p.hry, p.hrz);

    if (rig.loaded) {
      const B = rig.bones;
      for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder']) B[n].quaternion.copy(rig.restQ[n]);
      rig.fbx.updateMatrixWorld(true);
      invModel.copy(rig.fbx.matrixWorld).invert();

      const hipY = clam((p.hipY - Y_OFF) / MODEL_SCALE + 0.06, 0.38, rig.restHipY + 0.08);
      vPos.set(-p.hipX / MODEL_SCALE, hipY, -p.hipZ / MODEL_SCALE);
      B.Hips.parent.updateWorldMatrix(true, false);
      conv.copy(B.Hips.parent.matrixWorld).invert().multiply(rig.fbx.matrixWorld);
      B.Hips.position.copy(vPos).applyMatrix4(conv);

      const turn = (name, x, y, z, base) => {
        eul.set(x, y, z, 'YXZ'); qTmp.setFromEuler(eul);
        if (base) B[name].quaternion.copy(rig.restQ[name]).multiply(qTmp); else B[name].quaternion.multiply(qTmp);
      };
      const sbYaw = isBoard ? 0.86 : 0;
      turn('Hips', p.spP * 0.22, p.spT * 0.18 + sbYaw, p.spR * 0.25, true);
      for (const [n, w] of [['Spine', 0.30], ['Spine1', 0.35], ['Spine2', 0.35]]) turn(n, p.spP * w * 0.88, p.spT * w * 0.88 + sbYaw * w * 0.22, p.spR * w * 0.85);
      turn('LeftShoulder', p.shL * 0.45, 0, p.shL * 0.55);
      turn('RightShoulder', p.shR * 0.45, 0, -p.shR * 0.55);
      turn('Neck', p.hdP * 0.46, p.hdY * 0.46 - sbYaw * 0.36, p.hdR * 0.46);
      turn('Head', p.hdP * 0.54, p.hdY * 0.54 - sbYaw * 0.42, p.hdR * 0.54);
      rig.fbx.updateMatrixWorld(true);
      invModel.copy(rig.fbx.matrixWorld).invert();

      // jambes : les chevilles suivent les fixations (ou les 2 straps du snowboard en stance profil)
      const legs = [['Left', isBoard ? rig.skiL : rig.skiL, 1], ['Right', isBoard ? rig.skiL : rig.skiR, -1]];
      legs.forEach(([name, ski], i) => {
        modelPose(B[name + 'UpLeg'], hipJ[i], qTmp);
        grabPt.set(0, 0.145, isBoard ? (i ? 0.27 : -0.27) : 0.02).applyMatrix4(ski.matrix);
        toModel(grabPt.x, grabPt.y, grabPt.z, ankle[i]);
        pole.set((i ? -1 : 1) * 0.16 - (i ? p.rr : p.lr) * 0.45, 0, 1);       // genoux un peu ouverts : allure baggy
        solveIK(hipJ[i], ankle[i], rig.len[name + 'UpLeg'], rig.len[name + 'Leg'], pole, knee[i], end[i]);
        aim(name + 'UpLeg', knee[i]);
        aim(name + 'Leg', end[i]);
        eul.set(-(i ? p.rp : p.lp), i ? p.ryw : p.lyw, -(i ? p.rr : p.lr), 'YXZ'); qSwing.setFromEuler(eul);
        orientFromRest(name + 'Foot', qSwing);
      });

      // mains : posées sur les genoux en recherche de vitesse
      const tk = ground ? smooth(R.tuck) : 0;
      if (tk > 0.02) {
        for (let i = 0; i < 2; i++) {
          toSkier(knee[i], kneeSk[i]);
          kneeSk[i].x += (i ? 1 : -1) * 0.06; kneeSk[i].y += 0.07; kneeSk[i].z -= 0.05;
          handSk[i].lerp(kneeSk[i], tk);
        }
      }
      // grabs : la main va chercher le point exact sur le ski
      if (sec.grab > 0.01 && sec.grabId) {
        for (const [h, s, x, y, z] of GRAB_POSES[sec.grabId].hold) {
          grabPt.set(x, y, z).applyMatrix4(s === 'L' ? rig.skiL.matrix : rig.skiR.matrix);
          handSk[h === 'L' ? 0 : 1].lerp(grabPt, smooth(sec.grab));
        }
      }
      ['Left', 'Right'].forEach((name, i) => {
        modelPose(B[name + 'Arm'], shoulder[i], qTmp);
        toModel(handSk[i].x, handSk[i].y, handSk[i].z, hand[i]);
        pole.set((i ? -1 : 1) * lerp(0.55, 0.45, tk), lerp(-0.45, -0.25, tk), -0.85);
        solveIK(shoulder[i], hand[i], rig.len[name + 'Arm'], rig.len[name + 'ForeArm'], pole, elbow[i], end[i]);
        aim(name + 'Arm', elbow[i]);
        aim(name + 'ForeArm', end[i]);
        modelPose(B[name + 'Hand'], end[i], qTmp);
        toSkier(end[i], handSk[i]);
      });
    }

    // bâtons : dans la main, pointe vers l'arrière, jamais plantée sous la neige
    [rig.poleL, rig.poleR].forEach((g, i) => {
      g.position.copy(handSk[i]);
      vA.set((i ? 1 : -1) * p.poleOut * 0.65, -(1 - 0.78 * clam(p.poleBack, 0, 1)), 0.30 + 0.75 * clam(p.poleBack, 0, 1)).normalize();
      if (ground) {
        const minY = (0.05 - handSk[i].y) / 0.95;
        if (vA.y < minY) { vA.y = minY; vA.normalize(); }
      }
      g.quaternion.setFromUnitVectors(vB.set(0, -1, 0), vA);
    });
  }

  return {
    rig, load, mount, applySet, buildSki, update, reset, resetPoseSprings, bump, pop: popImpulse, land: onLand,
    // lecture pour les tests
    get absorb() { return { legs: land.legs, torso: land.torso, arms: land.arms }; },
    handsAndSkis: () => ({ hands: handSk.map((v) => v.clone()), skiL: rig.skiL.matrix.clone(), skiR: rig.skiR.matrix.clone() }),
  };
}
