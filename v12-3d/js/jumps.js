// Vitesse au sol, vitesse tenue dans l'élan, décollage et vol (V7).
// Les mêmes fonctions servent au jeu et au test automatique des sauts.
import { clam, lerp, ease } from './maths.js';
import { PARK, MAP_BIGAIR, baseY } from './park.js';

export const G_SNOW = 11.4;
export const G_AIR = 9.81;
const AIR_DRAG = 0.0018;
const RAMP_LEAD = 6;

// V11 : une zone peut ne concerner qu'une LIGNE (xLo..xHi) : deux kickers de tailles différentes côte à côte ont chacun leur élan.
export function gateAt(s, x) {
  for (const g of PARK.gates) if (s >= g.s0 && s <= g.s1 && (x === undefined || g.xLo === undefined || (x >= g.xLo && x <= g.xHi))) return g;
  return null;
}

// V10 : l'élan dépend du JOUEUR. Avant chaque kick on tolère une plage de vitesses autour de la vitesse de conception :
// en dessous (freiner, mal viser) le saut est plus court, au-dessus (position vitesse) il est plus long. Au-delà de la plage,
// la vitesse est ramenée vers sa limite. Les kicks ne sont pas modifiés : seule la vitesse d'arrivée change.
export const GATE_LO = 0.7, GATE_HI = 1.0;

// V11 : montée en vitesse PROGRESSIVE avant un kick. Sur LEAD_IN mètres avant la zone d'élan, on accélère doucement (LEAD_ACC m/s²)
// vers la vitesse du saut au lieu de la rattraper d'un coup sur la rampe. Après un rail (vitesse basse) la transition est fluide.
export const LEAD_IN = 90, LEAD_ACC = 4.2;
export function leadGateAt(s, x) {
  let best = null;
  for (const g of PARK.gates) {
    if (g.kind !== 'kick' || s >= g.s0 || s < g.s0 - LEAD_IN) continue;
    if (x !== undefined && g.xLo !== undefined && (x < g.xLo - 4 || x > g.xHi + 4)) continue;          // la ligne est choisie quelques mètres avant
    if (!best || g.s0 < best.s0) best = g;
  }
  return best;
}

// Accélération « juste à temps » : on ne commence à monter que lorsque la distance restante l'exige (marge 30 %), à LEAD_ACC constant.
function leadAccel(speed, s, lg, dt) {
  const lo = lg.v - GATE_LO;
  if (speed >= lo) return speed;
  const need = (lo - speed) / LEAD_ACC, left = (lg.s0 - s) / Math.max(speed, 5);
  return left <= need * 1.3 ? Math.min(lo, speed + LEAD_ACC * dt) : speed;
}

// Zones contrôlées : plafond dans les rails, plage de vitesses d'élan avant chaque kick.
export function applyGate(speed, s, braking, dt, x) {
  const g = gateAt(s, x);
  const lg = (!g || g.kind === 'rails') && !braking ? leadGateAt(s, x) : null;
  if (lg) {                                   // V11 : kick proche : montée progressive (même à la sortie d'une zone de rails)
    const up = leadAccel(speed, s, lg, dt);
    if (up !== speed) return up;
    if (!g) return speed;
  }
  if (!g) return speed;
  // V11 : sortie de saut vers un rail : on freine en douceur (avant : brutal) ; sur la rampe la correction reste plus ferme
  if (g.kind === 'rails') return speed > g.cap ? speed + (g.cap - speed) * ease(1.3, dt) : speed;
  const onRamp = s >= g.rampS - RAMP_LEAD;
  const lo = g.v - GATE_LO, hi = g.v + GATE_HI;
  const k = ease(onRamp ? 6 : 2.2, dt);
  if (speed > hi) return speed + (hi - speed) * k;
  if (speed < lo && !braking) return Math.min(lo, speed + Math.max((lo - speed) * k, LEAD_ACC * dt));
  return speed;
}

export function stepGroundSpeed(speed, o, dt) {
  const { map, mapIdx, slp, s, tuck, carve, skid, boost, braking, x } = o;
  const grav = -G_SNOW * Math.sin(slp);
  const mu = map.muBase + skid * 0.16 + Math.abs(carve) * (map.isPowder ? 0.036 : 0.018);
  const drag = lerp(map.dragBase, map.dragTuck, tuck);
  speed += (grav - mu * G_SNOW * Math.cos(slp) - drag * speed * speed + tuck * 0.85 + (boost > 0 ? 1.8 : 0)) * dt;
  const minSpd = braking ? 4.0 : (mapIdx === MAP_BIGAIR ? 12.0 : 8.2);   // V11 : vitesse plancher plus basse (était 14,5 / 10,2)
  if (speed < minSpd) speed += (minSpd - speed) * ease(2.2, dt);
  const g = gateAt(s, x);
  let max = lerp(map.maxSpdCruise, map.maxSpdTuck, tuck) + (boost > 0 ? 1.8 : 0);
  if (g && g.kind === 'kick') max = Math.max(max, g.v + GATE_HI + 0.4);
  else if (!g || g.kind === 'rails') { const lg = leadGateAt(s, x); if (lg) max = Math.max(max, lg.v - GATE_LO + 0.4); }   // V11 : on laisse monter vers l'élan du prochain kick
  if (speed > max) speed += (max - speed) * ease(2.8, dt);
  speed = clam(speed, 3.8, max + 1.5);
  return applyGate(speed, s, braking, dt, x);
}

// Vitesse de décollage : tangente réelle de la lèvre + impulsion du pop.
export function launchVector(kick, speed, yaw, pop) {
  const slopeHere = baseY(kick.sLip - 0.5) - baseY(kick.sLip + 0.5); // pente de la piste (positive)
  const ang = Math.atan(kick.lipSlope - slopeHere);
  const h = speed * Math.cos(ang);
  return { vx: h * Math.sin(yaw), vy: speed * Math.sin(ang) + pop, vz: -h * Math.cos(yaw) };
}

export function stepFlight(p, steer, dt) {
  p.vy -= G_AIR * dt;
  const dr = 1 - AIR_DRAG * Math.hypot(p.vx, p.vy, p.vz) * dt;
  p.vx *= dr; p.vy *= dr; p.vz *= dr;
  p.vx += steer * 1.15 * dt;
  p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
}
