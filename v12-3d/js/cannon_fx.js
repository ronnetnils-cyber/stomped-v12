// V9 : jet de neige des canons. Tout est calculé dans le shader (aucun coût CPU) :
//  - des flocons brillants (additifs, ils scintillent, très visibles la nuit) ;
//  - un nuage de brume de neige qui gonfle et retombe doucement en aval.
// Chaque particule suit une trajectoire balistique freinée par l'air, depuis la bouche du canon.

const VERT = /* glsl */`
attribute vec4 aR;
uniform float uTime, uScale, uV0, uLife, uKind, uDrag, uGrav;
uniform vec3 uDir, uWind, uGround;
varying float vA, vTw, vK;
void main() {
  float ph = fract(uTime / uLife + aR.x);
  float t = ph * uLife;
  vec3 side = normalize(cross(uDir, vec3(0.0, 1.0, 0.0)));
  vec3 up2 = cross(side, uDir);
  float ang = aR.z * 6.2831853;
  float cone = (uKind > 0.5 ? 0.10 : 0.19) + 0.12 * aR.y;
  float rad = sqrt(aR.w) * cone;
  vec3 dir = normalize(uDir + side * cos(ang) * rad + up2 * sin(ang) * rad);
  float v = uV0 * (0.50 + 0.70 * aR.y);
  float k = uDrag * (uKind > 0.5 ? 1.0 : 1.6);
  float run = (1.0 - exp(-k * t)) / k;
  vec3 p = dir * v * run;
  p.y -= 0.5 * uGrav * (uKind > 0.5 ? 1.0 : 0.38) * t * t;
  // turbulence + vent : le nuage s'étale et dérive
  float tb = (uKind > 0.5 ? 0.35 : 1.1) * (t * 0.55 + 0.1);
  p += uWind * t * (uKind > 0.5 ? 0.7 : 1.4);
  p += vec3(sin(t * 1.7 + aR.z * 40.0), 0.5 * sin(t * 1.3 + aR.w * 30.0), cos(t * 1.9 + aR.y * 50.0)) * tb * 0.55;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  float groundY = uGround.x + uGround.z * (wp.z - uGround.y);
  float above = wp.y - groundY;
  float a = smoothstep(0.0, 0.10, ph) * (1.0 - smoothstep(0.62, 1.0, ph)) * smoothstep(0.05, 0.55, above);
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  float sz = uKind > 0.5 ? (0.07 + 0.12 * aR.w) : (0.7 + 3.4 * ph) * (0.7 + 0.6 * aR.y);
  gl_PointSize = clamp(sz * uScale / max(0.5, -mv.z), uKind > 0.5 ? 1.6 : 2.0, uKind > 0.5 ? 16.0 : 150.0);
  vA = a;
  vTw = 0.5 + 0.5 * sin(uTime * (7.0 + 17.0 * aR.x) + aR.z * 90.0);
  vK = aR.y;
}`;

const FRAG = /* glsl */`
uniform vec3 uCol, uCol2;
uniform float uGlow, uKind;
varying float vA, vTw, vK;
void main() {
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float soft = uKind > 0.5 ? 0.0 : 0.0;
  float disc = pow(1.0 - smoothstep(soft, 1.0, r), uKind > 0.5 ? 2.2 : 1.35);
  if (vA < 0.01 || disc < 0.01) discard;
  if (uKind > 0.5) {
    // flocon : étincelle qui scintille (puissance élevée = brèves lueurs vives), plus forte la nuit
    float tw = pow(vTw, 5.0);
    float lum = 0.55 + 2.4 * tw * (0.5 + uGlow);
    vec3 c = mix(uCol, uCol2, vK) * lum;
    gl_FragColor = vec4(c, disc * vA * (0.75 + 0.6 * uGlow));
  } else {
    gl_FragColor = vec4(mix(uCol, uCol2, uGlow), disc * vA * mix(0.36, 0.24, uGlow));
  }
}`;

let GEO_FLAKE = null, GEO_MIST = null;
function geometry(THREE, n) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
  const r = new Float32Array(n * 4);
  for (let i = 0; i < r.length; i++) r[i] = Math.random();
  g.setAttribute('aR', new THREE.BufferAttribute(r, 4));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 1e5);
  return g;
}

// uni : { time: {value}, glow: {value} } partagés par tous les jets (mis à jour une fois par image)
export function createPlumeFactory(THREE, PSU) {
  const uni = { time: { value: 0 }, glow: { value: 0 } };
  GEO_FLAKE = GEO_FLAKE || geometry(THREE, 1500);
  GEO_MIST = GEO_MIST || geometry(THREE, 420);
  const mat = (kind, o) => new THREE.ShaderMaterial({
    uniforms: {
      uTime: uni.time, uGlow: uni.glow, uScale: PSU, uKind: { value: kind },
      uV0: { value: o.v0 }, uLife: { value: kind > 0.5 ? 3.6 : 5.2 }, uDrag: { value: 0.42 }, uGrav: { value: 3.4 },
      uDir: { value: new THREE.Vector3(...o.dir) }, uWind: { value: new THREE.Vector3(o.windX || 0.5, 0, o.windZ || -0.6) },
      uGround: { value: new THREE.Vector3(o.groundY, o.groundZ, o.slope) },
      uCol: { value: kind > 0.5 ? new THREE.Color(0.86, 0.94, 1.0) : new THREE.Color(0.96, 0.98, 1.0) },
      uCol2: { value: kind > 0.5 ? new THREE.Color(1.0, 1.0, 1.0) : new THREE.Color(0.50, 0.58, 0.78) },
    },
    vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false,
    blending: kind > 0.5 ? THREE.AdditiveBlending : THREE.NormalBlending,
  });
  return {
    uni,
    // o : { dir:[x,y,z] (local), v0, groundY, groundZ, slope }
    make(o) {
      const g = new THREE.Group();
      const mist = new THREE.Points(GEO_MIST, mat(0, o));
      const flakes = new THREE.Points(GEO_FLAKE, mat(1, o));
      for (const p of [mist, flakes]) { p.frustumCulled = false; p.renderOrder = 4; p.userData.ownMat = true; g.add(p); }
      return g;
    },
    update(time, glow) { uni.time.value = time; uni.glow.value = glow; },
  };
}
