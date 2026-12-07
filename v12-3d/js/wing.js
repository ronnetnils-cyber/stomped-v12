// V12 · 1.2 : PHYSIQUE AÉRODYNAMIQUE RÉALISTE DE SPEEDRIDING (portance 3D, traînée polaire, pendule roulis/tangage, abattée & ressource).
// Utilise strictement G_AIR = 9.81 (js/jumps.js) sans modifier aucune constante de gravité ni les contrôles de base.
import { clam, lerp, smooth, wrapA } from './maths.js';
import { G_AIR } from './jumps.js';

export const WING_PHYS = {
  mass: 82.0,              // kg : skieur + skis + sellette + voile
  rho: 1.02,               // kg/m³ : densité de l'air alpin (~2 000 m, vallée de Chamonix)
  area: 10.5,              // m² : surface à plat de la voile de speedriding (5,6 m × 2,35 m × 0,80)
  lineLen: 5.0,            // m : longueur du pendule pilote-voile
  inflate: 0.85,           // s : durée de gonflage complet des caissons
  // Polaire parabolique : CD = cd0 + kInd * CL² + cdBrake
  clTrim: 0.445,           // CL neutre (finesse ≈ 3,16 · vitesse ≈ 17,9 m/s)
  clBar: 0.285,            // CL accélérateur / piqué (finesse ≈ 2,46 · vitesse ≈ 22,2 m/s)
  clBrake: 0.900,          // CL freins / ressource (finesse ≈ 3,73 · vitesse stabilisée ≈ 12,7 m/s)
  cd0: 0.112,              // traînée parasite (profil + suspentage + skieur)
  cdBarDelta: -0.008,      // gain de profil en position accélérée
  cdBrakeExtra: 0.012,     // traînée additionnelle de courbure bord de fuite aux grands freins
  kInd: 0.145,             // coefficient de traînée induite 1 / (π · AR · e)
  bankMax: 0.78,           // rad (≈ 45°) : roulis max en virage engagé
  rollOmega: 3.4,          // rad/s : réactivité pendulaire en roulis
  rollZeta: 0.82,          // amortissement aérodynamique du roulis
  pitchOmega: 2.35,        // rad/s : fréquence propre du pendule de tangage (abattée / ressource)
  pitchZeta: 0.76,         // amortissement aérodynamique du tangage
  flareH: 5.2,             // m : hauteur d'effet de sol et d'arrondi progressif avant toucher
};

function polarAt(u) {
  const P = WING_PHYS;
  u = clam(u, -1, 1);
  const cl = u >= 0 ? lerp(P.clTrim, P.clBar, u) : lerp(P.clTrim, P.clBrake, -u);
  const cdExtra = u >= 0 ? P.cdBarDelta * u : P.cdBrakeExtra * (-u) * (-u);
  const cd = P.cd0 + cdExtra + P.kInd * cl * cl;
  return { cl, cd };
}

// Vitesse air stabilisée et finesse théorique en vol droit stabilisé pour u ∈ [-1, 1] (-1 = freins, +1 = accélérateur)
export function wingGlide(u) {
  const P = WING_PHYS;
  const { cl, cd } = polarAt(u);
  const q0 = 0.5 * P.rho * P.area;
  const cr = Math.hypot(cl, cd);
  const v = Math.sqrt((P.mass * G_AIR) / (q0 * cr));
  return { v: Math.round(v * 100) / 100, gr: Math.round((cl / cd) * 100) / 100, cl, cd };
}

export function wingStart(p) {
  const hs = Math.max(4.0, Math.hypot(p.vx, p.vz));
  const vy = p.vy || 0;
  return {
    infl: 0,
    head: Math.atan2(p.vx, -p.vz),
    bank: 0,
    rollVel: 0,
    pitch: 0,          // rad : décalage pendulaire voile/pilote (+ = cabré ressource, - = abattée piqué)
    pitchVel: 0,
    flightPath: Math.atan2(vy, hs),
    u: 0,
    prevU: 0,
    sink: Math.max(0, -vy),
    vAir: Math.hypot(hs, vy),
    loadG: 1.0,
    brakeL: 0,
    brakeR: 0,
  };
}

// Intégration aérodynamique 3D : portance L ⊥ vitesse inclinée du roulis, traînée D opposée à V, gravité exacte G_AIR,
// couplage pendulaire tangage (abattée au lâcher / accélérateur, ressource au freinage et en sortie de virage).
export function stepWing(p, w, inp, dt, clearance) {
  const P = WING_PHYS;
  dt = Math.min(dt, 0.05);
  const subN = dt > 0.02 ? 2 : 1;
  const h = dt / subN;
  const q0 = 0.5 * P.rho * P.area;

  const uCmd = clam(inp.u || 0, -1, 1);
  const tCmd = clam(inp.t || 0, -1, 1);

  for (let step = 0; step < subN; step++) {
    w.infl = Math.min(1, w.infl + h / P.inflate);
    const infl = smooth(w.infl);

    // Effet de sol et arrondi automatique près du relief (coussin d'air + arrondi du pilote avant toucher des skis)
    let flareBrake = 0, groundLift = 1.0, groundInd = 1.0;
    if (clearance < P.flareH) {
      const prox = 1 - smooth(Math.max(0, clearance) / P.flareH);
      groundLift = 1 + 0.24 * prox;
      groundInd = 1 - 0.25 * prox;
      flareBrake = prox * prox * (uCmd <= 0 ? 0.80 : 0.68);
    }

    const uTarget = clam(uCmd - flareBrake, -1, 1);
    w.prevU = w.u;
    w.u += (uTarget - w.u) * (1 - Math.exp(-5.2 * h));
    const uRate = (w.u - w.prevU) / Math.max(1e-4, h); // < 0 = tirage freins (ressource), > 0 = relâcher / piqué (abattée)

    // Roulis pendulaire amorti + dissymétrie des commandes gauche / droite
    const bankTarget = tCmd * P.bankMax * infl;
    const rollAcc = P.rollOmega * P.rollOmega * (bankTarget - w.bank) - 2 * P.rollZeta * P.rollOmega * w.rollVel;
    w.rollVel += rollAcc * h;
    w.bank = clam(w.bank + w.rollVel * h, -P.bankMax * 1.12, P.bankMax * 1.12);

    // Décomposition de la vitesse air courante
    let hs = Math.hypot(p.vx, p.vz);
    if (hs > 0.5) {
      const velHead = Math.atan2(p.vx, -p.vz);
      w.head = wrapA(w.head + wrapA(velHead - w.head) * (1 - Math.exp(-8.0 * h)));
    }
    const vSq = Math.max(20.0, p.vx * p.vx + p.vy * p.vy + p.vz * p.vz);
    const vAir = Math.sqrt(vSq);
    const gamma = Math.atan2(p.vy, Math.max(1.5, hs)); // angle de pente air (< 0 en descente)
    const gammaRate = clam((gamma - w.flightPath) / Math.max(1e-4, h), -4.0, 4.0);

    // Tangage pendulaire (abattée / ressource) :
    // - Tirer les freins (uRate < 0) freine la voile au-dessus du pilote -> cabré (+pitch) -> pic d'incidence (ressource)
    // - Relâcher les freins ou accélérer (uRate > 0) laisse l'aile plonger devant le pilote -> abattée (-pitch)
    // - Amortissement longitudinal de voilure (-gammaRate) qui stabilise naturellement la phugoïde
    const pitchTrim = -0.06 * w.u - 0.10 * w.bank * w.bank;
    const surgeForcing = -0.36 * clam(uRate, -4.5, 4.5) + 0.018 * (vAir - 17.9) - 0.42 * gammaRate;
    const pitchAcc = P.pitchOmega * P.pitchOmega * (pitchTrim - w.pitch) - 2 * P.pitchZeta * P.pitchOmega * w.pitchVel + surgeForcing;
    w.pitchVel += pitchAcc * h;
    w.pitch = clam(w.pitch + w.pitchVel * h, -0.42, 0.44);

    // Coefficients aérodynamiques instantanés (polaire + incidence dynamique de ressource/abattée + amortissement de pente)
    const pol = polarAt(w.u);
    const dynCl = clam(pol.cl + 0.38 * w.pitch - 0.16 * gammaRate, 0.16, 1.18) * groundLift;
    const openDrag = (1 - infl) * 0.22; // sur-traînée de gonflage des caissons à l'ouverture
    const dynCd = P.cd0 + (w.u >= 0 ? P.cdBarDelta * w.u : P.cdBrakeExtra * w.u * w.u) + P.kInd * groundInd * dynCl * dynCl + openDrag;

    const liftMag = q0 * vSq * dynCl * infl;
    const dragMag = q0 * vSq * dynCd * (0.28 + 0.72 * infl);

    // Repère aérodynamique : tHat = direction du vol 3D, nUp = perpendiculaire haute dans le plan vertical, rHat = droite horizontale
    const sinH = Math.sin(w.head), cosH = Math.cos(w.head);
    const cosG = Math.cos(gamma), sinG = Math.sin(gamma);
    const tx = sinH * cosG, ty = sinG, tz = -cosH * cosG;
    const ux = -sinH * sinG, uy = cosG, uz = cosH * sinG;
    const rx = cosH, rz = sinH; // ry = 0

    // Direction de la portance inclinée de l'angle de roulis w.bank autour du vecteur vitesse
    const cosB = Math.cos(w.bank), sinB = Math.sin(w.bank);
    const lx = ux * cosB + rx * sinB;
    const ly = uy * cosB;
    const lz = uz * cosB + rz * sinB;

    // Somme des forces / masse : Portance + Traînée + Gravité (G_AIR inchangée !) + lacet de frein intérieur
    const invM = 1 / P.mass;
    const brakeYawAcc = sinB * 1.35 * infl; // freinage dissymétrique du demi-bord de fuite intérieur
    let ax = (liftMag * lx - dragMag * tx) * invM + rx * brakeYawAcc;
    let ay = (liftMag * ly - dragMag * ty) * invM - G_AIR;
    let az = (liftMag * lz - dragMag * tz) * invM + rz * brakeYawAcc;

    // Coussin final d'arrondi à basse hauteur (< 3,2 m) : arrondit la trajectoire tangentiellement avant le contact des skis
    if (clearance < 3.2 && p.vy < -1.8 && infl > 0.60) {
      const f = 1 - clam(clearance / 3.2, 0, 1);
      ay += (-1.6 - p.vy) * (5.8 * f);
    }

    p.vx += ax * h;
    p.vy += ay * h;
    p.vz += az * h;

    // Alignement aérodynamique latéral (pas de dérapage latéral de la carène voilure)
    const hNew = Math.hypot(p.vx, p.vz);
    if (hNew > 1.0 && infl > 0.2) {
      const yawRate = ((liftMag * sinB * invM) + brakeYawAcc) / Math.max(5.5, hNew);
      w.head = wrapA(w.head + yawRate * h);
      const latBlend = 1 - Math.exp(-9.5 * infl * h);
      const vxAligned = Math.sin(w.head) * hNew, vzAligned = -Math.cos(w.head) * hNew;
      p.vx = lerp(p.vx, vxAligned, latBlend);
      p.vz = lerp(p.vz, vzAligned, latBlend);
    }

    p.x += p.vx * h;
    p.y += p.vy * h;
    p.z += p.vz * h;

    w.flightPath = gamma;
    w.sink = -p.vy;
    w.vAir = Math.hypot(p.vx, p.vy, p.vz);
    w.loadG = liftMag / (P.mass * G_AIR);
    const symBrk = Math.max(0, -w.u);
    w.brakeL = clam(symBrk + Math.max(0, -tCmd) * 0.65, 0, 1);
    w.brakeR = clam(symBrk + Math.max(0, tCmd) * 0.65, 0, 1);
  }
  return w;
}
