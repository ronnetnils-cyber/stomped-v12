// Accroche et collisions des rails V9.
// - Accroche : seulement si la trajectoire passe réellement au-dessus / sur le rail (plus d'aimant à distance).
// - Collider : le rail est un volume solide. On le heurte de côté ou de face, on bute dessus, et on chute si le choc est violent.
// Mathématiques pures (testables avec Node).
import { clam, smooth } from './maths.js';

export const CAPTURE = {
  reachX: 0.55,       // V9 : un tout petit rattrapage, seulement quand la trajectoire passe déjà (m au-delà de la zone de prise)
  tolBase: 0.80,      // demi-largeur de prise d'un rail fin (m) : il faut viser le rail
  tolBox: 0.95,       // demi-largeur de prise d'une box (m)
  upper: 0.85,        // le skieur est accroché dès qu'il passe sous « dessus du rail + 0,85 m »
  lower: 0.95,        // ... à condition d'être au-dessus de « dessus du rail − 0,95 m » à l'image précédente
  maxRise: 3.8,       // on peut même s'accrocher en montant encore un peu (saut depuis la bosse d'entrée)
  groundReach: 1.3,   // aimant au sol vers une box d'entrée en glisse
};

export const SOLID = {
  bodyR: 0.30,        // rayon du skieur (m)
  clear: 0.30,        // les pieds doivent être au moins 30 cm sous le dessus du rail pour le heurter
  crashFront: 8.0,    // vitesse (m/s) de face au-delà de laquelle on chute
  crashSide: 4.2,     // vitesse latérale (m/s) au-delà de laquelle on chute
};

export function visualWidth(rail) { return rail.isBox ? rail.w : Math.max(rail.w, 0.12); }

export function railTolerance(rail) {
  return Math.max(rail.isBox ? CAPTURE.tolBox : CAPTURE.tolBase, visualWidth(rail) * 0.5 + 0.55);
}

// Appelé à chaque image en l'air. Renvoie { rail, s } si on s'accroche.
export function captureRail(R, rails, prevY, prevS, railSample, dt) {
  if (R.vy > CAPTURE.maxRise) return null;
  const curS = -R.z;
  for (const rail of rails) {
    if (rail === R.lastRail && R.railCool > 0) continue;
    if (curS < rail.s0 - 3.5 || prevS > rail.s1 + 0.6) continue;
    const sIn = clam(curS, rail.s0, rail.s1);
    const sm = railSample(rail, sIn);
    if (!sm) continue;
    const dx = rail.cx - R.x, adx = Math.abs(dx);
    const tol = railTolerance(rail);
    // rattrapage minuscule : seulement si on passe déjà presque dessus (jamais depuis 5 m)
    if (adx > tol && adx < tol + CAPTURE.reachX && R.y > sm.y - 0.4 && R.y < sm.y + 2.4 && R.air > 0.12) {
      R.x += dx * (1 - Math.exp(-4.0 * dt)) * 0.5;
    }
    if (curS < rail.s0 - 0.9) continue;
    if (Math.abs(rail.cx - R.x) > tol) continue;
    if (R.y <= sm.y + CAPTURE.upper && prevY >= sm.y - CAPTURE.lower) return { rail, s: sIn };
  }
  return null;
}

// Collision avec le volume des rails. pos = R (x, y, z, vx, vy, vz modifiés si choc).
// prevS : abscisse à l'image précédente. Renvoie null ou { rail, kind: 'side' | 'front', impact, soft }.
export function railCollide(R, rails, railSample, prevS) {
  const curS = -R.z;
  for (const rail of rails) {
    if (rail === R.lastRail && R.railCool > 0) continue;
    const lo = Math.min(prevS, curS), hi = Math.max(prevS, curS);
    if (hi < rail.s0 - 0.05 || lo > rail.s1) continue;
    const sIn = clam(curS, rail.s0, rail.s1);
    const sm = railSample(rail, sIn);
    if (!sm) continue;
    if (R.y > sm.y - SOLID.clear) continue;              // au-dessus du rail : c'est l'accroche qui décide
    const hw = visualWidth(rail) * 0.5 + SOLID.bodyR;
    const dx = R.x - rail.cx;
    if (Math.abs(dx) >= hw) continue;
    // de face : on vient d'avant le début du rail ; sinon on est entré par le côté
    const front = prevS < rail.s0 - 0.02 && curS >= rail.s0 - 0.02;
    if (front) {
      const impact = Math.hypot(R.vx, R.vz);
      R.z = -(rail.s0 - 0.25);
      R.vz *= -0.12; R.vx *= 0.25;
      return { rail, kind: 'front', impact, soft: impact < SOLID.crashFront };
    }
    const side = dx >= 0 ? 1 : -1;
    const impact = Math.abs(R.vx);
    R.x = rail.cx + side * (hw + 0.02);
    R.vx = Math.abs(R.vx) * 0.3 * side + side * 0.8;
    R.vz *= 0.7;
    return { rail, kind: 'side', impact, soft: impact < SOLID.crashSide };
  }
  return null;
}

// Au sol : une box d'entrée (ride-on) attire doucement le skieur qui arrive droit dessus.
export function groundMagnet(x, sNew, rails, lastRail, dt) {
  for (const rail of rails) {
    if (!rail.rideOn || rail === lastRail) continue;
    const ahead = rail.s0 - sNew;
    if (ahead > -0.5 && ahead < 6 && Math.abs(x - rail.cx) < CAPTURE.groundReach) {
      x += (rail.cx - x) * (1 - Math.exp(-2.4 * dt)) * 0.4;
    }
  }
  return x;
}

export function groundTolerance(rail) {
  return Math.max(1.0, visualWidth(rail) * 0.5 + 0.7);
}
