// Neige V7 : relief fin (grain, dameuse, vent), scintillements, et traces réellement creusées.
//
// Principe des traces :
//  1. chaque ski « dessine » son passage dans une image cachée vue du dessus (la carte de déformation :
//     rouge = profondeur, vert = bourrelet de neige poussée, bleu = trait de carre) ;
//  2. près du skieur, une grille fine remplace le terrain et ses points descendent selon cette image ;
//  3. toutes les surfaces de neige l'utilisent aussi pour l'éclairage et l'ombre au fond des sillons.
import * as THREE from 'three';
import { clam, lerp, h2 } from './maths.js';

const WIN_X = 40;        // la carte couvre x = -40 .. +40 m
const WIN_S = 80;        // et 80 m le long de la piste (elle se réutilise en boucle)
const AHEAD = 24;        // bande effacée devant le skieur
const PATCH_CELLS = 14, PATCH_L = 24, PATCH_BACK = 16;   // cases de terrain en largeur, longueur (m)
const MAX_QUADS = 600;

/* ---------------- Textures de relief (générées une fois, répétables) ---------------- */
function valueNoise(u, v, px, py, salt) {
  const x = u * px, y = v * py;
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const a = xf * xf * (3 - 2 * xf), b = yf * yf * (3 - 2 * yf);
  const H = (i, j) => h2((((i % px) + px) % px) + salt * 7919, (((j % py) + py) % py) + salt * 104729);
  const p = H(xi, yi), q = H(xi + 1, yi), r = H(xi, yi + 1), s = H(xi + 1, yi + 1);
  return p + (q - p) * a + (r - p) * b + (p - q - r + s) * a * b;
}

// RG = pente (dérivée de la hauteur), B = hauteur
function slopeTexture(N, heightFn, anisotropy) {
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = heightFn(x / N, y / N);
  const gx = new Float32Array(N * N), gy = new Float32Array(N * N);
  let sum = 0, lo = Infinity, hi = -Infinity;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    gx[i] = h[y * N + (x + 1) % N] - h[y * N + (x + N - 1) % N];
    gy[i] = h[((y + 1) % N) * N + x] - h[((y + N - 1) % N) * N + x];
    sum += gx[i] * gx[i] + gy[i] * gy[i];
    if (h[i] < lo) lo = h[i];
    if (h[i] > hi) hi = h[i];
  }
  const k = 1 / (2.6 * Math.sqrt(sum / (2 * N * N)));
  const data = new Uint8Array(N * N * 4);
  for (let i = 0; i < N * N; i++) {
    data[i * 4] = Math.round((clam(gx[i] * k, -1, 1) * 0.5 + 0.5) * 255);
    data[i * 4 + 1] = Math.round((clam(gy[i] * k, -1, 1) * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = Math.round(((h[i] - lo) / (hi - lo)) * 255);
    data[i * 4 + 3] = 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = anisotropy;
  t.needsUpdate = true;
  return t;
}

// Grain de neige : petites boules et arêtes de cristaux
const grainHeight = (u, v) =>
  valueNoise(u, v, 22, 22, 1) * 0.45
  + valueNoise(u, v, 53, 53, 2) * 0.34
  + (1 - Math.abs(valueNoise(u, v, 118, 118, 3) * 2 - 1)) * 0.30
  + Math.pow(valueNoise(u, v, 71, 71, 4), 4) * 0.55;

// Relief moyen : mottes et rides de vent (étirées en travers de la pente)
const windHeight = (u, v) =>
  valueNoise(u, v, 5, 5, 5) * 0.55
  + valueNoise(u, v, 13, 13, 6) * 0.24
  + Math.pow(1 - Math.abs(valueNoise(u + valueNoise(u, v, 4, 4, 8) * 0.12, v, 6, 21, 7) * 2 - 1), 2) * 0.34
  + valueNoise(u, v, 41, 41, 9) * 0.08;

/* ---------------- Shaders ---------------- */
const COMMON_GLSL = /* glsl */`
uniform sampler2D uDef;
uniform vec2 uDefWin;      // s min / s max valides
uniform vec2 uDefH;        // profondeur max, hauteur max du bourrelet (m)
uniform vec4 uPatch;       // x0, x1, z0, z1 de la grille fine
vec3 defAt(vec2 p){        // p = (x, z)
  float s = -p.y;
  if (s < uDefWin.x || s > uDefWin.y || abs(p.x) > ${(WIN_X - 0.1).toFixed(1)}) return vec3(0.0);
  return texture2D(uDef, vec2((p.x + ${WIN_X.toFixed(1)}) / ${(WIN_X * 2).toFixed(1)}, s / ${WIN_S.toFixed(1)})).rgb;
}
float defHeight(vec3 d){
  return d.g * uDefH.y * (1.0 - clamp(d.r * 2.6, 0.0, 1.0)) - d.r * uDefH.x;
}
`;

const FRAG_PARS = /* glsl */`
uniform vec3 uSunDir; uniform float uSparkle; uniform vec3 uSssCol; uniform vec3 uWarmCol; uniform float uPowder;
uniform sampler2D uGrain; uniform sampler2D uWind;
varying vec3 vSnowWP; varying vec3 vSnowWN;
${COMMON_GLSL}
float snH(vec2 p){ p = fract(p * vec2(0.1271, 0.3117)); p += dot(p, p.yx + 34.53); return fract((p.x + p.y) * p.x); }
// pente (x,z) lue dans une texture tournée de l'angle (c,s)
vec2 slopeAt(sampler2D t, vec2 p, float scale, vec2 rot, out float h){
  mat2 R = mat2(rot.x, rot.y, -rot.y, rot.x);
  vec3 c = texture2D(t, (R * p) / scale).rgb;
  h = c.b;
  return (c.rg * 2.0 - 1.0) * R;
}
float sparkLayer(vec2 p, float size, vec3 N, vec3 H){
  vec2 q = p / size, cell = mod(floor(q), 4096.0), f = fract(q) - 0.5;
  float r1 = snH(cell + 3.7), r2 = snH(cell + 41.3), r3 = snH(cell + 87.9);
  float on = step(0.78 - uPowder * 0.07, snH(cell + 13.1));
  float dotM = 1.0 - smoothstep(0.10, 0.42, length(f - (vec2(r1, r2) - 0.5) * 0.4));
  vec3 facet = normalize(N + (vec3(r1, r3 * 0.4, r2) - vec3(0.5, 0.2, 0.5)) * 1.15);
  return on * dotM * pow(max(dot(facet, H), 0.0), 150.0);
}
`;

// Calcule la normale détaillée et ajuste couleur + brillance
const FRAG_SURFACE = /* glsl */`
#include <normal_fragment_maps>
vec2 wp = vSnowWP.xz;
vec3 Nbase = normalize(vSnowWN);
float dist = length(cameraPosition - vSnowWP);
vec2 dpx = dFdx(wp), dpy = dFdy(wp);
float foot = sqrt(max(1e-8, length(dpx) * length(dpy)));   // taille d'un pixel au sol (m)

// --- traces (inutile au loin : on n'y verrait rien) ---
vec3 def = vec3(0.0);
vec2 gDef = vec2(0.0);
float snowK = mix(1.0, smoothstep(0.55, 0.82, vColor.g), uPowder);   // V10 freeride : pas de traces sur la roche nue (parc : inchangé)
if (dist < 36.0) {
  def = defAt(wp) * snowK;
  float e = 0.045;
  gDef = (vec2(defHeight(defAt(wp + vec2(e, 0.0)) * snowK), defHeight(defAt(wp + vec2(0.0, e)) * snowK)) - defHeight(def)) / e;
  float gl2 = length(gDef);
  if (gl2 > 1.5) gDef *= 1.5 / gl2;
  gDef *= 1.0 - 0.65 * smoothstep(0.07, 0.30, foot);
}
float tracked = smoothstep(0.02, 0.22, def.r);

// --- grain et vent ---
float hA, hB, hC;
vec2 gGrain = slopeAt(uGrain, wp, 0.93, vec2(0.9994, 0.0349), hA);
vec2 gMicro = slopeAt(uGrain, wp, 0.29, vec2(0.7986, 0.6018), hB);
vec2 gWind  = slopeAt(uWind,  wp, 6.1,  vec2(0.9659, 0.2588), hC);
vec2 grad = gGrain * mix(0.19, 0.25, uPowder) + gMicro * 0.17 * (1.0 - smoothstep(5.0, 16.0, dist))
          + gWind * mix(0.05, 0.20, uPowder);
grad *= 1.0 - tracked * 0.55;                     // neige tassée = plus lisse

// --- sillons de dameuse (velours côtelé, ~6,5 cm) ---
float lane = floor((wp.x + 2.2) / 4.4);
float cx = wp.x + 0.035 * sin(wp.y * 0.23 + lane * 2.1) + snH(vec2(lane, 7.0)) * 0.06;
float ph = cx / 0.065;
float aa = 1.0 - smoothstep(0.22, 0.62, fwidth(ph));
vec3 broad = texture2D(uWind, wp * vec2(0.047, 0.019)).rgb;
float scuff = smoothstep(0.24, 0.50, broad.b);
float groom = (1.0 - uPowder) * (1.0 - smoothstep(21.4, 23.2, abs(wp.x)))
            * (1.0 - smoothstep(0.24, 0.42, abs(Nbase.x))) * (1.0 - tracked) * mix(0.35, 1.0, scuff);
float a6 = ph * 6.2831853;
grad.x += (sin(a6) + 0.32 * sin(2.0 * a6)) * 0.34 * groom * aa;
float ridge = 0.5 - 0.5 * cos(a6);
float seamD = (fract((wp.x + 2.2) / 4.4) - 0.5) * 4.4;
float seam = abs(seamD) - 2.2;                    // 0 au raccord entre deux passages
grad.x += sign(seamD) * exp(-seam * seam * 160.0) * 0.22 * groom;

// trait de carre : fines stries dans le fond
grad.x += sin(wp.x * 190.0) * 0.18 * def.b * (1.0 - smoothstep(0.004, 0.012, foot));
grad += gDef;

vec3 Nw = normalize(Nbase - vec3(grad.x, 0.0, grad.y) * Nbase.y);
normal = normalize((viewMatrix * vec4(Nw, 0.0)).xyz);

// --- couleur ---
diffuseColor.rgb *= 0.885 + broad.b * 0.035 + (hA - 0.5) * 0.05 + (hC - 0.5) * 0.04 * uPowder;
diffuseColor.rgb *= 1.0 - (1.0 - ridge) * 0.050 * groom * aa;
diffuseColor.rgb *= 1.0 + (snH(vec2(lane, 3.0)) - 0.5) * 0.030 * (1.0 - uPowder);
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.66, 0.79, 0.97), clamp(def.r * mix(0.80, 0.95, uPowder), 0.0, 1.0));
diffuseColor.rgb *= mix(vec3(1.0), vec3(0.62, 0.76, 0.98), def.b * 0.75);
diffuseColor.rgb *= 1.0 + def.g * (1.0 - def.r) * 0.07;
roughnessFactor = mix(mix(0.60, 0.76, uPowder), 0.46, tracked) + (hA - 0.5) * 0.14;
`;

// Ombre au fond des sillons + cristaux qui scintillent
const FRAG_LIGHT = /* glsl */`
#include <lights_fragment_end>
{
  vec2 L = uSunDir.xz / max(0.05, length(uSunDir.xz));
  float tanE = uSunDir.y / max(0.05, length(uSunDir.xz));
  if (def.r + def.g > 0.003 || tracked > 0.0 || (dist < 20.0 && uPowder > 0.5)) {
    float here = defHeight(def);
    float occ = max(defHeight(defAt(wp + L * 0.07) * snowK) - here - 0.07 * tanE * 0.55,
                    defHeight(defAt(wp + L * 0.17) * snowK) - here - 0.17 * tanE * 0.55);
    occ = clamp(occ / 0.045, 0.0, 1.0);
    reflectedLight.directDiffuse *= 1.0 - occ * 0.72;
    reflectedLight.directSpecular *= 1.0 - occ * 0.9;
  }
  if (dist < 34.0) {
    float lit = smoothstep(0.08, 0.55, length(reflectedLight.directDiffuse));
    vec3 V = normalize(cameraPosition - vSnowWP);
    vec3 H = normalize(uSunDir + V);
    float lv = log2(max(1.0, foot * 2.6 / 0.016));
    float sp = sparkLayer(wp, 0.016 * exp2(floor(lv + 0.5)), Nbase, H);
    float glow = sp * uSparkle * lit * (1.0 - tracked * 0.7) * (1.0 - smoothstep(18.0, 34.0, dist)) * snowK;   // V10 : pas de cristaux sur la roche nue
    reflectedLight.directSpecular += vec3(1.0, 0.98, 0.95) * glow * (11.0 + uPowder * 4.0);
  }
}
`;

const FRAG_GRADE = /* glsl */`
{
  vec3 N = normalize(vSnowWN);
  vec3 V = normalize(cameraPosition - vSnowWP);
  float ndl = dot(N, uSunDir);
  float shadowBand = 1.0 - smoothstep(-0.18, 0.54, ndl);
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * mix(vec3(1.0), uSssCol * 1.48, 0.46), shadowBand);
  gl_FragColor.rgb *= mix(vec3(1.0), uWarmCol, smoothstep(0.18, 0.85, ndl) * 0.25);
  float fres = pow(1.0 - max(dot(N, V), 0.0), 3.6);
  gl_FragColor.rgb += mix(uSssCol, vec3(1.0), 0.7) * fres * (0.09 + uPowder * 0.07) * (1.0 - smoothstep(10.0, 95.0, length(cameraPosition - vSnowWP)));
}
#include <tonemapping_fragment>`;

const STAMP_VS = /* glsl */`
attribute vec2 aW; attribute vec4 aSeg; attribute vec4 aPar; attribute vec2 aEx;
varying vec2 vW; varying vec4 vSeg; varying vec4 vPar; varying vec2 vEx;
void main(){ vW = aW; vSeg = aSeg; vPar = aPar; vEx = aEx; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const STAMP_FS = /* glsl */`
varying vec2 vW; varying vec4 vSeg; varying vec4 vPar; varying vec2 vEx;
float h21(vec2 p){ p = fract(mod(p, 977.0) * vec2(0.1271, 0.3117)); p += dot(p, p.yx + 34.53); return fract((p.x + p.y) * p.x); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); vec2 u = f*f*(3.0-2.0*f);
  return mix(mix(h21(i), h21(i+vec2(1.,0.)), u.x), mix(h21(i+vec2(0.,1.)), h21(i+vec2(1.,1.)), u.x), u.y); }
void main(){
  vec2 a = vSeg.xy, ba = vSeg.zw - a, pa = vW - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0);
  vec2 d = pa - ba * h;
  float len = length(d);
  float side = (ba.x * pa.y - ba.y * pa.x) >= 0.0 ? 1.0 : -1.0;   // +1 = à gauche du sens de marche
  float hw = vPar.x, rough = vEx.y;
  float r = len + ((vn(vW * 17.0) - 0.5) + (vn(vW * 41.0) - 0.5) * 0.6) * rough;
  float core = 1.0 - smoothstep(hw * 0.62, hw * 1.38, r);
  float depth = vPar.y * core * (0.93 + vn(vW * 9.0) * 0.07);
  // carre : trait net et plus profond du côté intérieur du virage
  float ed = (len * side + sign(vEx.x) * hw * 0.62) / 0.022;
  float groove = abs(vEx.x) * exp(-ed * ed) * step(len, hw * 1.5);
  depth = min(1.0, depth + groove * 0.28);
  float ring = smoothstep(hw * 0.95, hw * 1.55, r) * (1.0 - smoothstep(hw * 1.7, hw * 3.0, r));
  float berm = ring * (side > 0.0 ? vPar.z : vPar.w) * (0.55 + vn(vW * 23.0) * 0.75);
  gl_FragColor = vec4(depth, clamp(berm, 0.0, 1.0), groove, 1.0);
}`;

export function createSnow({ renderer, quality, anisotropy, gridStep }) {
  const RES = quality >= 2 ? 2048 : quality === 1 ? 1536 : 1024;
  const hasPatch = quality >= 1;

  const target = new THREE.WebGLRenderTarget(RES, RES, {
    type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.RepeatWrapping,
    magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false,
  });

  const uniforms = {
    uSunDir: { value: new THREE.Vector3(0.58, 0.52, -0.62) },
    uSparkle: { value: 1.0 },
    uSssCol: { value: new THREE.Color('#4c7cc9') },
    uWarmCol: { value: new THREE.Color('#fffbf2') },
    uPowder: { value: 0 },
    uGrain: { value: slopeTexture(512, grainHeight, anisotropy) },
    uWind: { value: slopeTexture(512, windHeight, anisotropy) },
    uDef: { value: target.texture },
    uDefWin: { value: new THREE.Vector2(1e9, -1e9) },
    uDefH: { value: new THREE.Vector2(0.045, 0.022) },
    uPatch: { value: new THREE.Vector4(1e9, 1e9, 1e9, 1e9) },
  };
  function snowMaterial(kind) {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.65, metalness: 0.02 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, uniforms);
      let vs = sh.vertexShader.replace('#include <common>', `#include <common>
varying vec3 vSnowWP; varying vec3 vSnowWN;
${kind === 'patch' ? 'uniform float uPowder;' + String.fromCharCode(10) + COMMON_GLSL : ''}`);
      vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>
vSnowWN = normalize(mat3(modelMatrix) * objectNormal);
${kind === 'patch' ? `{
  vec2 q = (modelMatrix * vec4(transformed, 1.0)).xz;
  float edge = min(min(q.x - uPatch.x, uPatch.y - q.x), min(q.y - uPatch.z, uPatch.w - q.y));
  float snowK = mix(1.0, smoothstep(0.55, 0.82, color.g), uPowder);      // V10 freeride : la roche nue ne se creuse pas (parc : inchangé)
  transformed.y += defHeight(defAt(q) * snowK) * smoothstep(0.0, 0.8, edge);
}` : ''}
vSnowWP = (modelMatrix * vec4(transformed, 1.0)).xyz;`);
      sh.vertexShader = vs;
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\n' + FRAG_PARS)
        .replace('#include <normal_fragment_maps>', FRAG_SURFACE)
        .replace('#include <lights_fragment_end>', FRAG_LIGHT)
        .replace('#include <tonemapping_fragment>', FRAG_GRADE);
    };
    m.customProgramCacheKey = () => 'snow-v7-' + kind;
    return m;
  }

  const material = snowMaterial('plain');

  /* ---------------- Grille fine autour du skieur ---------------- */
  // Chaque sommet du terrain de base tombe exactement sur un sommet de la grille fine.
  const SUB_X = quality >= 2 ? 12 : 9;
  const ROWS = 2 * Math.ceil(PATCH_L / gridStep / 2);
  const SUB_S = Math.max(2, Math.round(gridStep / (quality >= 2 ? 0.12 : 0.16)));
  const NX = PATCH_CELLS * SUB_X + 1, NS = ROWS * SUB_S + 1;
  const pgeo = new THREE.BufferGeometry();
  const dyn = () => new THREE.BufferAttribute(new Float32Array(NX * NS * 3), 3).setUsage(THREE.DynamicDrawUsage);
  pgeo.setAttribute('position', dyn()); pgeo.setAttribute('normal', dyn()); pgeo.setAttribute('color', dyn());
  const pidx = new Uint32Array((NX - 1) * (NS - 1) * 6);
  for (let i = 0, q = 0; i < NS - 1; i++) for (let j = 0; j < NX - 1; j++) {
    const a = i * NX + j, b = a + NX, c = a + 1, d = b + 1;
    pidx[q++] = a; pidx[q++] = c; pidx[q++] = b; pidx[q++] = b; pidx[q++] = c; pidx[q++] = d;
  }
  pgeo.setIndex(new THREE.BufferAttribute(pidx, 1));
  const patch = new THREE.Mesh(pgeo, snowMaterial('patch'));
  patch.frustumCulled = false; patch.receiveShadow = true; patch.visible = false;
  let patchKey = '';
  const colJ = new Int32Array(NX), colF = new Float32Array(NX), colX = new Float64Array(NX);

  // Les cases du terrain de base couvertes par la grille fine sont retirées (puis remises au déplacement).
  const holed = { list: [], saved: new Uint32Array(0), index: null };
  let dirtyLo = Infinity, dirtyHi = 0;
  const touch = (o) => { dirtyLo = Math.min(dirtyLo, o); dirtyHi = Math.max(dirtyHi, o + 6); };
  function restoreTerrain() {
    holed.list.forEach(touch);
    holed.list.forEach((o, n) => holed.index.set(holed.saved.subarray(n * 6, n * 6 + 6), o));
    holed.list.length = 0;
  }
  function cutTerrain(ter, nr, r0, r1, c0, c1) {
    restoreTerrain();
    const idx = ter.geo.index.array;
    holed.index = idx;
    if (holed.saved.length < (r1 - r0) * (c1 - c0) * 6) holed.saved = new Uint32Array((r1 - r0) * (c1 - c0) * 6);
    for (let r = r0; r < r1; r++) for (let c = c0; c < c1; c++) {
      const o = (r * (nr - 1) + c) * 6;
      holed.saved.set(idx.subarray(o, o + 6), holed.list.length * 6);
      holed.list.push(o);
      idx.fill(idx[o], o, o + 6);
      touch(o);
    }
    // n'envoie à la carte graphique que la partie modifiée
    ter.geo.index.clearUpdateRanges();
    ter.geo.index.addUpdateRange(dirtyLo, dirtyHi - dirtyLo);
    ter.geo.index.needsUpdate = true;
    dirtyLo = Infinity; dirtyHi = 0;
  }

  // Découpe la grille de base (mêmes triangles) : aucune fente entre les deux maillages.
  function buildPatch(c0, s0, s1, ter, xs) {
    const P = pgeo.attributes.position.array, N = pgeo.attributes.normal.array, C = pgeo.attributes.color.array;
    const bN = ter.geo.attributes.normal.array, bC = ter.geo.attributes.color.array, Y = ter.Y, nr = xs.length;
    for (let j = 0; j < NX; j++) {
      const c = Math.min(c0 + Math.floor(j / SUB_X), c0 + PATCH_CELLS - 1), f = j / SUB_X - (c - c0);
      colJ[j] = c; colF[j] = f; colX[j] = lerp(xs[c], xs[c + 1], f);
    }
    for (let i = 0; i < NS; i++) {
      const s = s0 + (i * (s1 - s0)) / (NS - 1);
      const fr = clam(s / ter.step - ter.s0, 0, ter.nc - 1.001);
      const r = Math.floor(fr), fi = fr - r;
      for (let j = 0; j < NX; j++) {
        const a = r * nr + colJ[j], b = a + nr, c = a + 1, d = b + 1, fj = colF[j];
        let i0, i1, i2, w1, w2;
        if (fi + fj <= 1) { i0 = a; i1 = b; i2 = c; w1 = fi; w2 = fj; } else { i0 = d; i1 = c; i2 = b; w1 = 1 - fi; w2 = 1 - fj; }
        const w0 = 1 - w1 - w2, v = (i * NX + j) * 3;
        P[v] = colX[j];
        P[v + 1] = Y[i0] * w0 + Y[i1] * w1 + Y[i2] * w2;
        P[v + 2] = -s;
        for (let k = 0; k < 3; k++) {
          N[v + k] = bN[i0 * 3 + k] * w0 + bN[i1 * 3 + k] * w1 + bN[i2 * 3 + k] * w2;
          C[v + k] = bC[i0 * 3 + k] * w0 + bC[i1 * 3 + k] * w1 + bC[i2 * 3 + k] * w2;
        }
      }
    }
    pgeo.attributes.position.needsUpdate = true; pgeo.attributes.normal.needsUpdate = true; pgeo.attributes.color.needsUpdate = true;
  }

  /* ---------------- Écriture des traces ---------------- */
  const sgeo = new THREE.BufferGeometry();
  const mk = (n) => new THREE.BufferAttribute(new Float32Array(MAX_QUADS * 4 * n), n).setUsage(THREE.DynamicDrawUsage);
  const A = { position: mk(3), aW: mk(2), aSeg: mk(4), aPar: mk(4), aEx: mk(2) };
  for (const k in A) sgeo.setAttribute(k, A[k]);
  const sidx = new Uint16Array(MAX_QUADS * 6);
  for (let q = 0; q < MAX_QUADS; q++) sidx.set([q * 4, q * 4 + 1, q * 4 + 2, q * 4 + 2, q * 4 + 1, q * 4 + 3], q * 6);
  sgeo.setIndex(new THREE.BufferAttribute(sidx, 1));
  const stampMat = new THREE.ShaderMaterial({
    vertexShader: STAMP_VS, fragmentShader: STAMP_FS, depthTest: false, depthWrite: false, toneMapped: false,
    side: THREE.DoubleSide, transparent: true,
    blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  });
  const stampMesh = new THREE.Mesh(sgeo, stampMat); stampMesh.frustumCulled = false;
  const stampScene = new THREE.Scene(); stampScene.add(stampMesh);

  const cgeo = new THREE.BufferGeometry();
  cgeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(2 * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage));
  cgeo.setIndex([0, 1, 2, 2, 1, 3, 4, 5, 6, 6, 5, 7]);
  const clearMesh = new THREE.Mesh(cgeo, new THREE.ShaderMaterial({
    vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'void main(){ gl_FragColor = vec4(0.0); }',
    depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending, side: THREE.DoubleSide,
  }));
  clearMesh.frustumCulled = false;
  const clearScene = new THREE.Scene(); clearScene.add(clearMesh);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

  let quads = 0, clearedTo = null;
  const savedColor = new THREE.Color();
  const prev = [null, null];

  function draw(scene) {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.render(scene, cam);
    renderer.setRenderTarget(null);
    renderer.autoClear = auto;
  }
  function wipe() {
    renderer.getClearColor(savedColor);
    const alpha = renderer.getClearAlpha();
    renderer.setRenderTarget(target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear(true, false, false);
    renderer.setRenderTarget(null);
    renderer.setClearColor(savedColor, alpha);
  }
  function clearBand(s0, s1) {
    const p = cgeo.attributes.position.array;
    const v0 = s0 / WIN_S - Math.floor(s0 / WIN_S), v1 = v0 + Math.min(1, (s1 - s0) / WIN_S);
    [0, -1].forEach((off, n) => {
      const a = (v0 + off) * 2 - 1, b = (v1 + off) * 2 - 1;
      p.set([-1, a, 0, 1, a, 0, -1, b, 0, 1, b, 0], n * 12);
    });
    cgeo.attributes.position.needsUpdate = true;
    draw(clearScene);
  }
  function flush() {
    if (!quads) return;
    for (const k in A) A[k].needsUpdate = true;
    sgeo.setDrawRange(0, quads * 6);
    draw(stampScene);
    quads = 0;
  }

  // Un tronçon de trace de (ax, as) à (bx, bs). par : largeur, profondeur, bourrelets gauche/droite, carre, irrégularité
  function stamp(ax, as, bx, bs, hw, depth, bermL, bermR, edge, rough) {
    const pad = hw * 3.1 + rough + 0.03;
    const x0 = Math.min(ax, bx) - pad, x1 = Math.max(ax, bx) + pad;
    const s0 = Math.min(as, bs) - pad, s1 = Math.max(as, bs) + pad;
    const v0 = s0 / WIN_S - Math.floor(s0 / WIN_S), v1 = v0 + (s1 - s0) / WIN_S;
    const copies = v1 > 1 ? [0, -1] : [0];
    for (const off of copies) {
      if (quads >= MAX_QUADS) flush();
      const base = quads * 4;
      for (let c = 0; c < 4; c++) {
        const x = c & 1 ? x1 : x0, s = c & 2 ? s1 : s0, v = (c & 2 ? v1 : v0) + off, i = base + c;
        A.position.setXYZ(i, ((x + WIN_X) / (WIN_X * 2)) * 2 - 1, v * 2 - 1, 0);
        A.aW.setXY(i, x, s);
        A.aSeg.setXYZW(i, ax, as, bx, bs);
        A.aPar.setXYZW(i, hw, depth, bermL, bermR);
        A.aEx.setXY(i, edge, rough);
      }
      quads++;
    }
  }

  const api = {
    material, patch, uniforms,
    get powder() { return uniforms.uPowder.value > 0.5; },
    // enfoncement visuel des skis dans la neige (m)
    get sink() { return this.powder ? 0.12 : 0.012; },

    setPowder(on) {
      uniforms.uPowder.value = on ? 1 : 0;
      uniforms.uDefH.value.set(on ? 0.23 : 0.058, on ? 0.10 : 0.028);
    },

    reset() { quads = 0; clearedTo = null; prev[0] = prev[1] = null; patchKey = ''; },

    lift() { prev[0] = prev[1] = null; },

    // ski : n° (0/1), position (x, s), carve -1..1, skid 0..1, slip = largeur balayée (m)
    ski(n, x, s, carve, skid, slip) {
      const p = prev[n];
      prev[n] = { x, s };
      if (!p || Math.abs(s - p.s) > 3 || Math.abs(x - p.x) > 3) return;
      const pow = this.powder;
      const c = Math.abs(carve), sk = clam(skid, 0, 1.2);
      const hw = (pow ? 0.122 : 0.077 - c * 0.014) + slip * 0.5 + sk * (pow ? 0.05 : 0.035);
      const depth = clam((pow ? 0.80 : 0.55) + c * 0.18 + sk * 0.2, 0, 1);
      const base = pow ? 0.7 : 0.35;
      const push = sk * 0.55 + c * 0.45;
      const outerLeft = carve > 0; // virage à droite : la neige part à gauche
      stamp(p.x, p.s, x, s, hw, depth,
        clam(base + (outerLeft ? push : -push * 0.4), 0, 1), clam(base + (outerLeft ? -push * 0.4 : push), 0, 1),
        c > 0.18 && slip < 0.12 ? carve * (pow ? 0.35 : 0.85) : 0,
        pow ? 0.045 + slip * 0.1 : 0.009 + slip * 0.12 + sk * 0.02);
    },

    // cratère (réception, chute)
    impact(x, s, radius, length, depth) {
      const pow = this.powder;
      stamp(x, s - length * 0.35, x, s + length * 0.65, radius, clam(depth * (pow ? 1 : 0.75), 0, 1), 0.9, 0.9, 0, pow ? 0.12 : 0.07);
    },

    // à appeler juste avant le rendu
    update(riderX, riderS, ter, xs) {
      if (clearedTo === null || riderS + AHEAD < clearedTo - 6 || riderS + AHEAD > clearedTo + 30) {
        wipe(); clearedTo = riderS + AHEAD;
      } else if (riderS + AHEAD - clearedTo > 0.5) {
        clearBand(clearedTo, riderS + AHEAD); clearedTo = riderS + AHEAD;
      }
      flush();
      uniforms.uDefWin.value.set(clearedTo - WIN_S + 0.2, clearedTo - 0.2);

      if (!hasPatch) return;
      const nr = xs.length;
      let c0 = 0; while (c0 < nr - 1 - PATCH_CELLS && xs[c0 + 1] <= riderX - PATCH_CELLS / 2) c0++;
      // la grille avance par pas de 2 rangées (~1 m)
      const sFirst = Math.floor((riderS - PATCH_BACK) / ter.step / 2) * 2;
      const r0 = clam(sFirst - ter.s0, 0, ter.nc - 1 - ROWS), r1 = r0 + ROWS;
      const key = c0 + ':' + (ter.s0 + r0) + ':' + ter.geo.attributes.position.version;
      if (key === patchKey) return;
      patchKey = key;
      const s0 = (ter.s0 + r0) * ter.step, s1 = (ter.s0 + r1) * ter.step;
      // Le terrain n'est retiré qu'à l'intérieur : une case de recouvrement tout autour empêche toute fente.
      cutTerrain(ter, nr, r0 + 2, r1 - 2, c0 + 1, c0 + PATCH_CELLS - 1);
      buildPatch(c0, s0, s1, ter, xs);
      patch.visible = true;
      uniforms.uPatch.value.set(xs[c0 + 1], xs[c0 + PATCH_CELLS - 1], -(s1 - 2 * ter.step), -(s0 + 2 * ter.step));
    },
  };
  return api;
}
