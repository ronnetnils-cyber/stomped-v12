// Figures aériennes V10 (V9 + vitesse de rotation plafonnée, taps à vitesse naturelle, difficulté = assistance seulement) : contrôles façon Riders Republic au clavier (flèches uniquement).
// Mathématiques pures (testables avec Node).
//
//  Flèche seule     : ← → = spin gauche / droite, ↓ = backflip, ↑ = frontflip
//  Deux flèches     : 1re = axe, 2e = côté (fenêtre de 0,15 s) :
//                       ↓ puis ←/→ = Rodeo     ↑ puis ←/→ = Misty
//                       ←/→ puis ↓ = Cork      ←/→ puis ↑ = Bio
//  Appui court < 0,20 s  : UNE figure, vitesse réglée sur le temps de vol restant.
//  Appui long  ≥ 0,20 s  : rotations multiples, aide à la réception au relâchement.
//
// V9 : réception à risque. Un écart trop grand à l'impact (inclinaison ou travers) fait chuter ; trois niveaux
// d'assistance (SIMPLE / NORMAL / DIFFICILE) règlent la largeur du cône où le skieur se redresse tout seul.
// En fin de vol, si le skieur est en arrière (backseat), ↑ ramène l'assiette vers l'avant (trop appuyer = spatules plantées).
//
// La rotation garde de l'inertie : au relâchement elle ralentit comme un ressort,
// elle ne s'arrête jamais net.
import { PI, TAU, DEG, clam, lerp, wrapA, ease, smooth } from './maths.js';

export const PENDING = 0.15;   // fenêtre pour une 2e flèche
export const HOLD = 0.20;      // au-delà : appui long
export const RATE = { spin: 5.5, back: 5.1, front: 5.3, rodeo: 6.0, misty: 5.9, cork: 6.5, bio: 6.3 };
// rotation d'une figure « appui court » (spin horizontal total)
export const TAP_SPAN = { spin: TAU, back: TAU, front: TAU, rodeo: 3 * PI, misty: 3 * PI, cork: 4 * PI, bio: 4 * PI };

// Plongée du corps pour les figures désaxées : axe, angle maximal (rad), souplesse de la courbe
export const OFF = {
  rodeo: { axis: [1, 0, 0.30], dip: 2.7, power: 0.85, back: true },
  misty: { axis: [1, 0, -0.25], dip: -2.7, power: 0.85, back: false },
  cork: { axis: [1, 0, 0.45], dip: 1.95, power: 1.0, back: true },
  bio: { axis: [1, 0, -0.35], dip: -2.05, power: 1.0, back: false },
};

const KEYS = ['u', 'd', 'l', 'r'];           // ordre = priorité : si deux flèches arrivent ensemble, la verticale compte en premier
const isH = (k) => k === 'l' || k === 'r';
const MIN_RATE = 0.30;                       // V9 : un appui court peut tourner très lentement sur un long vol (fin pile avant la réception)
const CAP = 1.22;                            // ... mais jamais plus vite que 122 %
const MAX_EXTRA_TURNS = 2;                   // V10 : chaque retape d'une figure « appui court » ajoute un tour (2 de plus au maximum)
const LAND_MARGIN = 0.17;                    // la figure se termine un peu avant le contact
const WN = 7.2, ZETA = 0.62;
// V10 : vitesse angulaire MAXIMALE d'une figure, quoi que fasse le joueur (appuis répétés, relâchement…). 3 appuis = 2 appuis.
export const vMax = (tk) => tk.rate * CAP;
export const MAX_JIT_YAW = 12 * DEG, MAX_JIT_ROLL = 6 * DEG;

// ---------------------------------------------------------------- difficulté aérienne
//  coneTilt / coneYaw : écart (°) en dessous duquel le skieur se redresse tout seul (touches relâchées)
//  assist             : force du redressement   crashTilt / crashYaw : écart (°) au-delà duquel on chute
//  autoStop           : une touche gardée jusqu'au sol s'arrête d'elle-même au dernier tour complet
//  lean               : ampleur du « backseat » de fin de vol
export const DIFFICULTY = {
  // V10 : la difficulté ne change QUE l'aide au redressement (cône + force) ; les limites de chute sont les mêmes partout.
  simple: { key: 'simple', label: 'SIMPLE', coneTilt: 62, coneYaw: 75, assist: 9.0, crashTilt: 62, crashYaw: 68, autoStop: true, lean: 1.2 },
  normal: { key: 'normal', label: 'NORMAL', coneTilt: 36, coneYaw: 46, assist: 5.5, crashTilt: 62, crashYaw: 68, autoStop: false, lean: 1.2 },
  hard: { key: 'hard', label: 'DIFFICILE', coneTilt: 14, coneYaw: 20, assist: 2.4, crashTilt: 62, crashYaw: 68, autoStop: false, lean: 1.2 },
};
let diff = DIFFICULTY.normal;
export function setDifficulty(key) { diff = DIFFICULTY[key] || DIFFICULTY.normal; return diff; }
export function getDifficulty() { return diff; }
// V11 · 1.3 : VERROU DE VITESSE ANGULAIRE. Quoi que fasse le joueur (spam de flèches, changement d'axe, relâchement près du sol), aucune
// composante visible de l'orientation ne change plus vite que ces limites : plus de « snap » ni de téléportation en fin de figure.
export const DIP_W = 11.0;       // rad/s : plongée du corps (rodeo / misty / cork / bio)
export const LEAN_W = 2.4;       // rad/s : backseat et redressement
export const ASSIST_W = 3.4;     // rad/s : aide à la réception (arrondi du dernier tour)
const CLEAN_W = 3.0;             // 1/s : fondu du redressement automatique
export const BRAKE_DEC = 15.0;   // rad/s² : décélération du frein (flèche opposée)
export const SHORT_DEC = 26.0;   // rad/s² : freinage appuyé quand il ne reste pas assez de temps de vol
export const RELEASE_DEC = 10.0; // rad/s² : amortissement au relâchement (l'élan se prolonge environ 0,5 s)
const FIX_WINDOW = 1.0;                      // en dessous de ce temps de vol restant, ↑ sert à redresser (sans figure en cours)
const FIX_RATE = 1.5;                        // rad/s de redressement tant que ↑ est tenue
const rnd = (R) => (R.rng ? R.rng() : Math.random());                 // ressort de fin de rotation (inertie)

export function resetTricks(R) {
  Object.assign(R, {
    airSpin: 0, spinVel: 0, airFlip: 0, flipVel: 0, airRoll: 0, rollVel: 0,
    off: 0, offVel: 0, offKind: null, offDir: 1, offFrom: 0, offSpan: TAU,
    dip: 0, dipKind: null, dipDir: 1, dipsDone: 0,
    trickMode: 'none', trickPeakMode: 'none', comboGrace: 0, tk: null,
    // Écart « steezy » tiré au sort à chaque saut : jamais exactement 0° à la réception
    jit: { yaw: (rnd(R) * 2 - 1) * MAX_JIT_YAW, roll: (rnd(R) * 2 - 1) * MAX_JIT_ROLL }, jitYaw: 0, jitRoll: 0,
    // backseat de fin de vol (rad, + = en arrière) ; fix = correction du joueur (↑) ; cleanK = redressement automatique
    leanT: (rnd(R) * 1.0 - 0.25) * 18 * DEG * diff.lean, lean: 0, fix: 0, cleanK: 0, fixing: false, hint: false,
    ti: { t: 0, prev: { u: false, d: false, l: false, r: false }, down: { u: -9, d: -9, l: -9, r: -9 }, pending: null, input: {} },
  });
}

// Flèches pressées juste avant le décollage : events = [{ k:'l'|'r'|'u'|'d', age: s, held: bool }]
export function primeTricks(R, events) {
  const ti = R.ti;
  // skip : touche tenue pour autre chose (butter au sol) : ni figure, ni nouvel appui en l'air
  ti.primed = [...events].filter((e) => !e.skip).sort((a, b) => b.age - a.age);
  for (const e of events) {
    ti.down[e.k] = -e.age;
    ti.prev[e.k] = !!e.held;     // une touche déjà tenue ne compte pas comme un nouvel appui
  }
}

// vitesse « humaine » : lancement progressif, plein régime, puis ouverture avant la fin de chaque tour
function shape(p) {
  if (p < 0.16) return lerp(0.80, 1.04, p / 0.16);
  if (p < 0.70) return 1.06;
  return lerp(1.06, 0.88, (p - 0.70) / 0.30);
}

const unit = (tk) => (tk.kind === 'back' || tk.kind === 'front' ? TAU : PI);
const isOff = (kind) => !!OFF[kind];

// Plus petite fin de rotation valide supérieure ou égale à a
function boundaryAtLeast(R, tk, a) {
  const u = unit(tk);
  let b = Math.ceil((a - 1e-6) / u) * u;
  if (isOff(tk.kind)) b = Math.max(b, R.offFrom + TAU);
  return Math.max(b, u);
}

function foldOff(R) {
  if (R.offKind) {
    R.dipsDone += dipCount(R);
    R.airSpin += R.offDir * R.off;
    R.off = 0; R.offVel = 0; R.offFrom = 0; R.offKind = null; R.offSpan = TAU;
  }
}

function dipCount(R) {
  if (!R.offKind) return 0;
  return (R.offFrom > 0 ? 1 : 0) + (R.off - R.offFrom > Math.min(R.offSpan, TAU) * 0.55 ? 1 : 0);
}

function spanCandidates(kind) {
  if (kind === 'spin') return [TAU, PI];
  if (isOff(kind)) {
    const out = [];
    for (let s = TAP_SPAN[kind]; s >= TAU - 1e-6; s -= PI) out.push(s);
    return out;
  }
  return [TAU];
}

// Démarre une figure. Retourne false si le temps de vol ne permet vraiment rien (appui court).
function startTrick(R, kind, dir, driver, tRem) {
  const ti = R.ti;
  foldOff(R);
  const held = !!ti.input[driver];
  const long = held && ti.t - ti.down[driver] >= HOLD;
  const tk = {
    kind, dir, driver, mode: long ? 'hold' : 'tap', a: 0, v: 0, rate: RATE[kind], goal: null, span: 0,
    base: kind === 'spin' ? R.airSpin : kind === 'back' || kind === 'front' ? R.airFlip : 0,
  };
  const avail = Math.max(tRem - LAND_MARGIN, 0.2);
  const cands = spanCandidates(kind);
  const feasible = cands.find((s) => s / avail <= tk.rate * CAP);
  tk.span = feasible ?? cands[cands.length - 1];
  tk.span0 = tk.span;
  if (tk.mode === 'tap' && feasible === undefined && kind !== 'spin') return false;
  if (isOff(kind)) {
    R.offKind = kind; R.offDir = dir; R.off = 0; R.offVel = 0; R.offFrom = 0;
    R.offSpan = tk.span;
    if (!R.dipKind) { R.dipKind = kind; R.dipDir = dir; }
  }
  R.tk = tk;
  const prio = { spin: 1, back: 2, front: 2, rodeo: 3, misty: 3, cork: 3, bio: 3 };
  if (prio[kind] >= (prio[R.trickPeakMode] || 0)) R.trickPeakMode = kind;
  return true;
}

function startFromKeys(R, first, second, tRem) {
  let kind, dir, driver = second || first;
  if (!second) {
    kind = isH(first) ? 'spin' : first === 'd' ? 'back' : 'front';
    dir = first === 'r' ? 1 : first === 'l' ? -1 : 1;
  } else if (isH(second)) {                     // vertical puis horizontale : Rodeo / Misty
    kind = first === 'd' ? 'rodeo' : 'misty';
    dir = second === 'r' ? 1 : -1;
  } else {                                      // horizontale puis verticale : Cork / Bio
    kind = second === 'd' ? 'cork' : 'bio';
    dir = first === 'r' ? 1 : -1;
  }
  return startTrick(R, kind, dir, driver, tRem);
}

const OPP = { l: 'r', r: 'l', u: 'd', d: 'u' };
const fixFree = (R) => !R.tk || R.tk.mode === 'done' || R.tk.driver !== 'u';   // ↑ ne redresse pas pendant un frontflip commandé par ↑
const canFix = (R, tRem) => tRem < FIX_WINDOW && fixFree(R) && !R.ti.pending;

function pressed(R, k, tRem) {
  const ti = R.ti, tk = R.tk;
  if (k === 'u' && canFix(R, tRem)) return;      // fin de vol : ↑ redresse (voir stepTricks), elle ne lance plus de frontflip
  if (ti.pending) {
    const p = ti.pending;
    if (isH(p.key) !== isH(k)) { ti.pending = null; startFromKeys(R, p.key, k, tRem); }
    return;
  }
  if (tk && tk.mode !== 'done') {
    // V11 · 1.3 : flèche OPPOSÉE à celle qui pilote la figure = FREIN : la rotation s'amortit et s'arrête sur le tour valide le plus proche
    if (k === OPP[tk.driver]) {
      if (!tk.brake) { tk.mode = 'settle'; tk.goal = null; tk.brake = true; }
      return;
    }
    // même touche retapée pendant une figure « appui court » : un tour de plus, à la MÊME vitesse (c'est au joueur de juger
    // si le vol est assez long : sinon il sous-tourne). Jamais plus vite : 3 appuis = 2 appuis.
    if (k === tk.driver && tk.mode === 'tap' && (tk.span - tk.span0) < MAX_EXTRA_TURNS * TAU - 1e-6) {
      tk.span += TAU;
      if (isOff(tk.kind)) R.offSpan = tk.span;
    }
    return;
  }
  ti.pending = { key: k, t0: ti.down[k] };
}

// ------------------------------------------------------------------ une image
// input : { l, r, u, d, grab } ; tRem : temps restant avant de toucher (s)
export function stepTricks(R, input, tRem, dt) {
  const ti = R.ti;
  ti.t += dt;
  ti.input = input;
  const boost = input.grab ? 1.06 : 1.0;

  if (ti.primed) {                               // appuis faits juste avant le décollage, traités avec le vrai temps de vol
    const list = ti.primed;
    ti.primed = null;
    for (const e of list) pressed(R, e.k, tRem);
  }
  for (const k of KEYS) {
    const now = !!input[k];
    if (now && !ti.prev[k]) { ti.down[k] = ti.t; pressed(R, k, tRem); }
    ti.prev[k] = now;
  }
  const pd = ti.pending;
  if (pd && (!input[pd.key] || ti.t - pd.t0 >= PENDING)) { ti.pending = null; startFromKeys(R, pd.key, null, tRem); }

  const tk = R.tk;
  if (tk && tk.mode !== 'done') drive(R, tk, input, tRem, dt, boost);
  else if (tk) tk.v = Math.abs(tk.v) < 0.01 ? 0 : tk.v * Math.exp(-9 * dt);   // l'élan visible s'éteint doucement
  writeFields(R);

  // plongée du corps (lissée)
  let dipT = 0;
  if (R.offKind) {
    const o = OFF[R.offKind];
    const p = clam((R.off - R.offFrom) / R.offSpan, 0, 1);
    dipT = o.dip * Math.pow(Math.max(0, Math.sin(p * PI)), o.power);
    // V11 : on ne change jamais d'axe de plongée tant que l'ancienne n'est pas résorbée (sinon l'orientation saute d'un coup)
    if (R.dipKind !== R.offKind || R.dipDir !== R.offDir) {
      if (Math.abs(R.dip) > 0.03) dipT = 0;
      else { R.dipKind = R.offKind; R.dipDir = R.offDir; }
    }
  }
  const dipW = clam(DIP_W - 1.0 * Math.abs(R.tk ? R.tk.v : 0), 4.0, DIP_W);   // la plongée ralentit quand le tour tourne déjà vite (vitesse totale bornée)
  R.dip += clam((dipT - R.dip) * ease(18, dt), -dipW * dt, dipW * dt);
  // L'écart apparaît dans les 0,5 dernières secondes ; il grandit avec la quantité de rotation (élan)
  const rot = Math.abs(R.airSpin) + R.off + Math.abs(R.airFlip) + R.dipsDone * TAU;
  const mag = 0.30 + 0.70 * clam(rot / (2 * TAU), 0, 1);
  const ramp = smooth((0.55 - tRem) / 0.40);
  const calm = 1 - R.cleanK;
  R.jitYaw = R.jit.yaw * mag * ramp * (1 - 0.55 * R.cleanK);      // un reste d'écart « steezy » subsiste après le redressement
  R.jitRoll = R.jit.roll * mag * ramp * (1 - 0.55 * R.cleanK);
  if (!R.offKind && Math.abs(R.dip) < 0.01) { R.dip = 0; R.dipKind = null; }

  // backseat : grandit avec la rotation, apparaît dans la dernière seconde de vol
  const flips = Math.abs(R.airFlip) / TAU + R.dipsDone, spins = (Math.abs(R.airSpin) + R.off) / TAU;
  const leanTarget = (R.leanT + (flips * 8 + spins * 3.5) * DEG * diff.lean) * smooth((1.0 - tRem) / 0.5);
  const free = !R.tk || R.tk.mode === 'done';
  const fixing = !!input.u && fixFree(R) && tRem < FIX_WINDOW && !ti.pending;
  R.fixing = fixing;
  if (fixing) R.fix = clam(R.fix - FIX_RATE * dt, -0.9, 0.45);
  const leanGoal = (leanTarget + R.fix) * calm;
  R.lean = ti.leanInit ? R.lean + clam(leanGoal - R.lean, -LEAN_W * dt, LEAN_W * dt) : (ti.leanInit = true, leanGoal);   // V11 : jamais de saut du backseat
  R.hint = R.leanT > 0 && R.lean > 13 * DEG && tRem < FIX_WINDOW && free && !fixing;

  // redressement automatique : touches relâchées, figure terminée, écart dans le cône de la difficulté
  const hands = !input.l && !input.r && !input.d && !fixing && !ti.pending;
  const nearlyDone = free || (R.tk.mode === 'tap' && R.tk.span - R.tk.a < 0.5);
  if (tRem < 0.55 && nearlyDone && hands) {
    const e = landingError(R);
    const inCone = e.tilt <= diff.coneTilt && e.yaw <= diff.coneYaw;
    const s = smooth((0.55 - tRem) / 0.35);
    if (inCone) {
      R.cleanK = Math.min(1, R.cleanK + Math.min((1 - R.cleanK) * ease(diff.assist * s, dt), CLEAN_W * dt));
      const toB = (v, u) => v + clam((Math.round(v / u) * u - v) * ease(diff.assist * s * 1.2, dt), -ASSIST_W * dt, ASSIST_W * dt);   // V11 : l'aide ne « claque » jamais la rotation
      R.airFlip = toB(R.airFlip, TAU); R.airSpin = toB(R.airSpin, PI);
    }
  }

  R.trickMode = R.tk && R.tk.mode !== 'done' ? R.tk.kind : 'none';
  return R.trickMode;
}

function drive(R, tk, input, tRem, dt, boost) {
  const ti = R.ti, down = !!input[tk.driver];
  if (tk.mode === 'tap' && down && ti.t - ti.down[tk.driver] >= HOLD) tk.mode = 'hold';
  if (tk.mode === 'hold' && !down) { tk.mode = 'settle'; tk.goal = null; }

  if (tk.mode === 'tap') {
    // V10 : vitesse « humaine » naturelle. Seul le PREMIER tour est accéléré (jusqu'à +22 %) s'il faut le finir avant le sol ;
    // les tours ajoutés par des retapes et les vols très longs ne sont plus calés automatiquement sur le temps de vol.
    const rem = tk.span - tk.a, u = unit(tk);
    const avail = Math.max(tRem - LAND_MARGIN, 0.18);
    let w = tk.rate * boost * shape((tk.a % u) / u);
    if (tk.a < tk.span0) {
      const need = (tk.span0 - tk.a) / avail;
      if (need > w) w = Math.min(need, vMax(tk));
    }
    w = Math.min(w, rem * 7.5 + 0.3);            // fin de tour en douceur
    tk.v += (w - tk.v) * ease(12, dt);
    tk.v = clam(tk.v, -vMax(tk), vMax(tk));
    tk.a += tk.v * dt;
    if (tk.span - tk.a <= 0.012) { tk.a = tk.span; tk.mode = 'done'; if (isOff(tk.kind)) R.offSpan = tk.span; }
    return;
  }

  if (tk.mode === 'hold') {
    const u = unit(tk);
    // un tour vient de se boucler et il n'y a plus le temps d'en faire un autre : on s'arrête là (assistance ±45°)
    const near = Math.round(tk.a / u) * u;
    const ahead = tk.a - near;
    const noTime = tRem < Math.max(0.26, (u / tk.rate) * 1.08);
    const midDip = isOff(tk.kind) && near < R.offFrom + R.offSpan - 0.1;
    if (diff.autoStop && noTime && near >= u * 0.99 && !midDip && ahead > -45 * DEG && ahead < 22 * DEG) {
      tk.mode = 'settle'; tk.goal = near;
    } else {
      let want = tk.rate * boost * shape((tk.a % u) / u);
      // le premier tour doit tenir dans le temps de vol : on accélère un peu si besoin
      const need = (boundaryAtLeast(R, tk, tk.a) - tk.a) / Math.max(tRem - LAND_MARGIN, 0.18);
      if (tk.a < (isOff(tk.kind) ? R.offFrom + R.offSpan : u) && need > want) want = Math.min(need, tk.rate * CAP);
      tk.v += (want - tk.v) * ease(10, dt);
      tk.v = clam(tk.v, -vMax(tk), vMax(tk));
      tk.a += tk.v * dt;
      if (isOff(tk.kind) && tk.a > R.offFrom + R.offSpan - 0.5 && tRem > TAU / tk.rate + 0.1) {
        R.offFrom += R.offSpan; R.offSpan = TAU;  // nouvelle plongée (double, triple…)
      }
      return;
    }
  }

  // V11 · 1.3 : fin de rotation = DÉCÉLÉRATION PURE vers le tour valide le plus proche (jamais de ré-accélération, jamais de « claquement »).
  //   frein (flèche opposée) : ferme ; relâchement : l'élan se prolonge et s'amortit progressivement (inertie).
  if (tk.goal === null) {
    tk.dec = tk.brake ? BRAKE_DEC : RELEASE_DEC;
    const stop = (Math.max(tk.v, 0) * Math.max(tk.v, 0)) / (2 * tk.dec);
    let b = boundaryAtLeast(R, tk, tk.a + stop);
    const prev = isOff(tk.kind) ? b - PI : b - unit(tk);
    const minValid = isOff(tk.kind) ? R.offFrom + TAU : unit(tk);
    if ((b - tk.a) / Math.max(tk.v * 0.6, 1.5) > tRem + 0.1) {          // plus assez de temps pour finir le tour : freinage appuyé, ou retour sur le tour précédent
      tk.dec = Math.max(tk.dec, SHORT_DEC);
      if ((b - tk.a) / Math.max(tRem - LAND_MARGIN, 0.15) <= vMax(tk) * 0.98) tk.chase = true;   // finir le tour avant le sol, sans dépasser le plafond
      else if (prev >= minValid - 1e-6 && prev >= tk.a - 0.9) b = prev;
    }
    tk.goal = b;
  }
  const dec = tk.dec || RELEASE_DEC;
  const dist = tk.goal - tk.a;
  let vWant = dist >= 0 ? Math.min(Math.max(tk.v, 0), Math.sqrt(2 * dec * dist), dist * 7) : -Math.min(1.8, -dist * 6);
  if (tk.chase && dist > 0.03) vWant = Math.max(vWant, Math.min(vMax(tk), dist / Math.max(tRem - LAND_MARGIN, 0.15)));
  tk.v += (vWant - tk.v) * ease(14, dt);
  tk.v = clam(tk.v, -2.0, vMax(tk));
  tk.a += tk.v * dt;
  if (isOff(tk.kind)) R.offSpan = Math.max(PI, tk.goal - R.offFrom);
  if (Math.abs(tk.goal - tk.a) < 0.012 && Math.abs(tk.v) < 0.08) { tk.a = tk.goal; tk.v = 0; tk.mode = 'done'; }
}

// But de la fin de rotation : la fin de tour valide la plus proche, en tenant compte de l'élan
function pickGoal(R, tk, tRem) {
  const u = unit(tk);
  const stop = (Math.abs(tk.v) / WN) * 0.8;
  const aPred = tk.a + stop;
  let b = boundaryAtLeast(R, tk, Math.max(aPred - 0.2 * u, tk.a + 0.25 * stop));   // jamais de demi-tour brutal
  const dist = b - tk.a;
  const tNeed = dist / Math.max(Math.abs(tk.v) * 0.6, 1.5);
  if (tNeed > tRem + 0.1) {
    const prev = isOff(tk.kind) ? b - PI : b - u;
    const minValid = isOff(tk.kind) ? R.offFrom + TAU : u;
    if (prev >= minValid - 1e-6 && prev >= tk.a - 0.45) b = prev;
  }
  return b;
}

function writeFields(R) {
  const tk = R.tk;
  if (!tk) return;
  const v = tk.v;
  if (tk.kind === 'spin') { R.airSpin = tk.base + tk.dir * tk.a; R.spinVel = tk.dir * v; }
  else if (tk.kind === 'back') { R.airFlip = tk.base + tk.a; R.flipVel = v; }
  else if (tk.kind === 'front') { R.airFlip = tk.base - tk.a; R.flipVel = -v; }
  else { R.off = tk.a; R.offVel = v; }
}

/* ---------------- Orientation ---------------- */
const axisQ = (x, y, z, a) => {
  const l = Math.hypot(x, y, z), s = Math.sin(a / 2) / l;
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const mul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
];
function rotate(q, v) {
  const t = mul(mul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [t[0], t[1], t[2]];
}

// Quaternion [x, y, z, w] de la figure en cours, par rapport à la posture de décollage
export function trickQuat(R) {
  let q = [0, 0, 0, 1];
  if (R.dipKind) {
    const o = OFF[R.dipKind];
    q = axisQ(o.axis[0], o.axis[1], o.axis[2] * R.dipDir, R.dip);
  }
  if (R.offKind) q = mul(q, axisQ(0, 1, 0, -R.offDir * R.off));
  q = mul(q, axisQ(0, 1, 0, -R.airSpin));
  q = mul(q, axisQ(1, 0, 0, R.airFlip + (R.lean || 0)));
  q = mul(q, axisQ(0, 0, 1, R.airRoll));
  // le bas du corps garde l'écart (le buste, lui, regarde déjà la réception)
  q = mul(q, axisQ(0, 1, 0, -R.jitYaw));
  return mul(q, axisQ(0, 0, 1, R.jitRoll));
}

// Écart à la réception : inclinaison (degrés), travers (degrés), arrivée en switch
export function landingError(R) {
  const q = trickQuat(R);
  const up = rotate(q, [0, 1, 0]), fwd = rotate(q, [0, 0, -1]);
  const tilt = Math.acos(clam(up[1], -1, 1)) / DEG;
  const heading = wrapA(Math.atan2(fwd[0], -fwd[2]) + (R.launchedSwitch ? PI : 0));
  const a = Math.abs(heading) / DEG;
  return { tilt, yaw: Math.min(a, Math.abs(180 - a)), isSwitch: a > 90, heading };
}

// Verdict de réception : chute si l'écart dépasse les limites de la difficulté. extra = marge en plus (rails)
export function landingVerdict(R, extra = 0, ignoreYaw = false) {
  const e = landingError(R), q = trickQuat(R);
  const up = rotate(q, [0, 1, 0]), fwd = rotate(q, [0, 0, -1]);
  let crash = null;
  if (e.tilt > diff.crashTilt + extra) crash = up[1] < 0 ? 'head' : fwd[1] < 0 ? 'nose' : 'back';
  else if (!ignoreYaw && e.yaw > diff.crashYaw + extra) crash = 'side';
  return { ...e, crash, inCone: e.tilt <= diff.coneTilt && e.yaw <= diff.coneYaw, crashTilt: diff.crashTilt, crashYaw: diff.crashYaw };
}

// Quantités de rotation utilisées pour nommer et noter la figure
export function trickTotals(R) {
  const dips = R.dipsDone + dipCount(R);
  const kind = R.offKind || R.dipKind;
  return {
    spin: Math.abs(R.airSpin + (R.offKind ? R.offDir * R.off : 0)),
    flip: Math.abs(R.airFlip) + dips * TAU,
    roll: Math.abs(R.airRoll),
    back: kind ? OFF[kind].back : R.airFlip >= 0,
  };
}
