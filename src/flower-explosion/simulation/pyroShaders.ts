const NOISE_GLSL = /* glsl */ `
vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
  const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
  const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

  vec3 i  = floor(v + dot(v, C.yyy));
  vec3 x0 = v - i + dot(i, C.xxx);

  vec3 g = step(x0.yzx, x0.xyz);
  vec3 l = 1.0 - g;
  vec3 i1 = min(g.xyz, l.zxy);
  vec3 i2 = max(g.xyz, l.zxy);

  vec3 x1 = x0 - i1 + C.xxx;
  vec3 x2 = x0 - i2 + C.yyy;
  vec3 x3 = x0 - D.yyy;

  i = mod289(i);
  vec4 p = permute(permute(permute(
            i.z + vec4(0.0, i1.z, i2.z, 1.0))
          + i.y + vec4(0.0, i1.y, i2.y, 1.0))
          + i.x + vec4(0.0, i1.x, i2.x, 1.0));

  float n_ = 0.142857142857;
  vec3 ns = n_ * D.wyz - D.xzx;

  vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

  vec4 x_ = floor(j * ns.z);
  vec4 y_ = floor(j - 7.0 * x_);

  vec4 x = x_ * ns.x + ns.yyyy;
  vec4 y = y_ * ns.x + ns.yyyy;
  vec4 h = 1.0 - abs(x) - abs(y);

  vec4 b0 = vec4(x.xy, y.xy);
  vec4 b1 = vec4(x.zw, y.zw);

  vec4 s0 = floor(b0) * 2.0 + 1.0;
  vec4 s1 = floor(b1) * 2.0 + 1.0;
  vec4 sh = -step(h, vec4(0.0));

  vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
  vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

  vec3 p0 = vec3(a0.xy, h.x);
  vec3 p1 = vec3(a0.zw, h.y);
  vec3 p2 = vec3(a1.xy, h.z);
  vec3 p3 = vec3(a1.zw, h.w);

  vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
  p0 *= norm.x;
  p1 *= norm.y;
  p2 *= norm.z;
  p3 *= norm.w;

  vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
  m = m * m;
  return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}

vec3 curlNoise(vec3 p) {
  const float e = 0.14;
  vec3 dx = vec3(e, 0.0, 0.0);
  vec3 dy = vec3(0.0, e, 0.0);
  vec3 dz = vec3(0.0, 0.0, e);

  float p_x0 = snoise(p - dx);
  float p_x1 = snoise(p + dx);
  float p_y0 = snoise(p - dy);
  float p_y1 = snoise(p + dy);
  float p_z0 = snoise(p - dz);
  float p_z1 = snoise(p + dz);

  float x = (p_y1 - p_y0) - (p_z1 - p_z0);
  float y = (p_z1 - p_z0) - (p_x1 - p_x0);
  float z = (p_x1 - p_x0) - (p_y1 - p_y0);

  return normalize(vec3(x, y, z) + vec3(1e-5));
}
`;

export const SIM_VERTEX_SHADER = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

export const VELOCITY_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPositionTex;
uniform sampler2D uVelocityTex;
uniform sampler2D uHomeTex;

uniform float uTime;
uniform float uDelta;
uniform float uTurbulence;
uniform float uCursorForce;
uniform float uReturnSpeed;
uniform float uReset;

uniform vec3 uPointerPos;
uniform vec3 uPointerVel;
uniform float uPointerActive;

uniform vec3 uBurstPos;
uniform float uBurstStrength;

${NOISE_GLSL}

void main() {
  vec4 posData = texture2D(uPositionTex, vUv);
  vec4 velData = texture2D(uVelocityTex, vUv);
  vec4 homeData = texture2D(uHomeTex, vUv);

  vec3 pos = posData.xyz;
  float energy = posData.w;
  vec3 vel = velData.xyz;
  float phase = velData.w;
  vec3 home = homeData.xyz;

  // On initial load or Reset: launch outward from compressed pyro core
  if (uReset > 0.5) {
    vec3 dir = normalize(home + vec3(0.001, 0.02, 0.001));
    vec3 swirl = vec3(
      sin(home.y * 2.4 + uTime),
      cos(home.z * 2.1 - uTime),
      sin(home.x * 2.3 + uTime)
    );
    vec3 initVel = dir * (2.6 + length(home) * 1.45) + swirl * 0.9 + vec3(0.0, 0.65, 0.0);
    gl_FragColor = vec4(initVel, fract(homeData.w * 7.13));
    return;
  }

  float dt = min(uDelta, 0.04);

  // Subtle living pyro breathing on the sculpted home target
  vec3 breath = vec3(
    sin(home.y * 1.4 + uTime * 0.55),
    cos(home.x * 1.3 - uTime * 0.45),
    sin(home.z * 1.5 + uTime * 0.5)
  ) * (0.09 + uTurbulence * 0.11);
  vec3 target = home + breath;

  // Spring cohesion back toward the billowing pyro lobes (softer when excited)
  vec3 toHome = target - pos;
  float cohesion = mix(1.8 + uReturnSpeed * 3.8, 0.42 + uReturnSpeed * 1.1, clamp(energy, 0.0, 1.0));
  vel += toHome * cohesion * dt;

  // Single-octave 3D curl-noise advection + analytic fine eddy harmonic
  vec3 c1 = curlNoise(pos * 0.78 + vec3(0.0, -uTime * 0.28, uTime * 0.12));
  vec3 fineEddy = vec3(
    sin(pos.y * 2.9 - uTime * 1.1),
    cos(pos.z * 2.7 + uTime * 0.9),
    sin(pos.x * 3.1 - uTime * 1.0)
  ) * 0.28;
  vec3 curlField = c1 * 0.78 + fineEddy;
  float curlAmp = (0.32 + uTurbulence * 1.45) * (0.45 + energy * 1.65);
  vel += curlField * curlAmp * dt;

  // Gentle thermal buoyancy when petals are disturbed/exploding
  vel.y += energy * (0.35 + uTurbulence * 0.55) * dt;

  // Interactive cursor fluid advection + vortex swirl + parting
  if (uPointerActive > 0.5) {
    vec3 toParticle = pos - uPointerPos;
    vec3 scaledDelta = vec3(toParticle.x, toParticle.y, toParticle.z * 0.55);
    float dist = length(scaledDelta);
    float radius = 1.65;

    if (dist < radius) {
      float falloff = smoothstep(radius, 0.0, dist);
      float falloffSq = falloff * falloff;
      vec3 dirOut = toParticle / (length(toParticle) + 0.001);
      float ptrSpeed = length(uPointerVel);

      // 1. Fluid drag along cursor stroke
      vel += uPointerVel * falloffSq * (2.6 * uCursorForce) * dt * 18.0;

      // 2. Pyroclastic vortex curl around cursor trajectory
      vec3 ptrDir = uPointerVel / (ptrSpeed + 0.001);
      vec3 vortex = cross(dirOut, ptrDir);
      vel += vortex * falloff * (1.5 + ptrSpeed * 3.2) * uCursorForce * dt * 8.0;

      // 3. Soft radial parting + billowing lift
      vel += (dirOut * 1.85 + vec3(0.0, 0.45, 0.35)) * falloffSq * (0.7 + ptrSpeed * 1.6) * uCursorForce * dt * 6.0;
    }
  }

  // Pyroclastic click / button explosion shockwave
  if (uBurstStrength > 0.001) {
    vec3 fromBurst = pos - uBurstPos;
    float bDist = length(fromBurst);
    float bRadius = 3.8;
    float bFalloff = smoothstep(bRadius, 0.0, bDist);
    vec3 bDir = fromBurst / (bDist + 0.001);
    vel += (bDir * 5.8 + c1 * 3.2 + vec3(0.0, 1.35, 0.4)) * bFalloff * uBurstStrength;
  }

  // Smooth aerodynamic drag + safety velocity clamp
  float drag = mix(2.85, 1.45, clamp(energy, 0.0, 1.0));
  vel *= exp(-drag * dt);

  float speed = length(vel);
  if (speed > 11.0) {
    vel = (vel / speed) * 11.0;
  }

  phase = fract(phase + dt * (0.28 + speed * 0.22));
  gl_FragColor = vec4(vel, phase);
}
`;

export const POSITION_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

varying vec2 vUv;

uniform sampler2D uPositionTex;
uniform sampler2D uVelocityTex;
uniform sampler2D uHomeTex;

uniform float uDelta;
uniform float uReset;
uniform vec3 uPointerPos;
uniform float uPointerActive;
uniform vec3 uBurstPos;
uniform float uBurstStrength;

void main() {
  vec4 posData = texture2D(uPositionTex, vUv);
  vec4 velData = texture2D(uVelocityTex, vUv);
  vec4 homeData = texture2D(uHomeTex, vUv);

  if (uReset > 0.5) {
    vec3 startPos = homeData.xyz * 0.14 + vec3(0.0, -0.35, 0.0);
    gl_FragColor = vec4(startPos, 1.0);
    return;
  }

  float dt = min(uDelta, 0.04);
  vec3 pos = posData.xyz + velData.xyz * dt;
  float energy = posData.w;

  energy *= exp(-1.15 * dt);

  float speed = length(velData.xyz);
  energy = max(energy, clamp(speed * 0.22, 0.0, 1.0));

  if (uPointerActive > 0.5) {
    vec3 d = pos - uPointerPos;
    float dist = length(vec3(d.x, d.y, d.z * 0.55));
    float hit = smoothstep(1.65, 0.0, dist);
    energy = max(energy, hit * 0.95);
  }

  if (uBurstStrength > 0.001) {
    float bDist = length(pos - uBurstPos);
    float bHit = smoothstep(3.8, 0.0, bDist) * min(uBurstStrength * 1.4, 1.0);
    energy = max(energy, bHit);
  }

  gl_FragColor = vec4(pos, clamp(energy, 0.0, 1.0));
}
`;

export const FLORET_VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute vec2 aRef;
attribute vec3 aSeed;
attribute float aTip;

uniform sampler2D uPositionTex;
uniform sampler2D uVelocityTex;

uniform vec4 uLobes[8];
uniform float uTime;
uniform float uPetalScale;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vTip;
varying float vEnergy;
varying float vSeed;
varying float vOcclusion;
varying float vSunLight;

mat3 axisAngleMatrix(vec3 axis, float angle) {
  vec3 a = normalize(axis + vec3(1e-5));
  float s = sin(angle);
  float c = cos(angle);
  float oc = 1.0 - c;
  return mat3(
    oc * a.x * a.x + c,       oc * a.x * a.y - a.z * s, oc * a.z * a.x + a.y * s,
    oc * a.x * a.y + a.z * s, oc * a.y * a.y + c,       oc * a.y * a.z - a.x * s,
    oc * a.z * a.x - a.y * s, oc * a.y * a.z + a.x * s, oc * a.z * a.z + c
  );
}

void main() {
  vec4 posData = texture2D(uPositionTex, aRef);
  vec4 velData = texture2D(uVelocityTex, aRef);

  vec3 instPos = posData.xyz;
  float energy = posData.w;
  vec3 vel = velData.xyz;
  float phase = velData.w;

  // Single-pass analytical lobe analysis:
  // Computes nearest outward normal, volumetric crevice AO, AND continuous
  // ray-sphere sun occlusion across all 8 billowing lobes in ONE loop.
  vec3 keyDir = normalize(vec3(0.32, 0.78, 0.54));
  vec3 outward = vec3(0.0, 1.0, 0.0);
  float bestScore = 999.0;
  float localDensity = 0.0;
  float shadowAcc = 0.0;

  for (int i = 0; i < 8; i++) {
    vec4 lobe = uLobes[i];
    vec3 delta = instPos - lobe.xyz;
    float dist = length(delta);
    float normDist = dist / lobe.w;

    if (normDist < bestScore) {
      bestScore = normDist;
      outward = delta / (dist + 0.001);
    }

    // Local crevice density
    localDensity += smoothstep(1.12, 0.14, normDist);

    // Analytical directional sun occlusion from this lobe
    vec3 toLobe = lobe.xyz - instPos;
    float proj = dot(toLobe, keyDir);
    if (proj > -lobe.w * 0.25) {
      vec3 closest = toLobe - keyDir * max(proj, 0.0);
      float perpDist = length(closest) / lobe.w;
      float occ = smoothstep(1.08, 0.15, perpDist) * smoothstep(-lobe.w * 0.25, lobe.w * 0.85, proj);
      shadowAcc += occ * 0.62;
    }
  }

  // Orthonormal basis aligned with outward pyro surface normal
  vec3 upRef = abs(outward.y) < 0.92 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(upRef, outward));
  vec3 bitangent = cross(outward, tangent);
  mat3 surfaceBasis = mat3(tangent, outward, bitangent);

  // Organic per-floret jitter + fluid tumble when advected by cursor/burst
  float speed = length(vel);
  float spinAngle = aSeed.x * 6.28318 + phase * 6.28318 * (0.25 + energy * 1.45);
  vec3 tumbleAxis = normalize(vec3(
    sin(aSeed.x * 12.7 + uTime * 0.3),
    cos(aSeed.y * 9.3),
    sin(aSeed.z * 15.1)
  ) + vel * 0.45);
  float tumbleAmount = 0.35 + min(speed * 0.38, 2.4);
  mat3 localRot = axisAngleMatrix(tumbleAxis, spinAngle * (0.25 + energy * 0.75) + tumbleAmount * 0.35);

  float sizeJitter = 0.76 + aSeed.y * 0.68;
  float finalScale = uPetalScale * sizeJitter * (1.0 + energy * 0.22);

  vec3 localPos = position * finalScale;
  localPos += normal * (sin(uTime * 6.0 + aSeed.x * 30.0) * 0.006 * aTip * (0.25 + energy * 1.4));

  vec3 rotatedPos = surfaceBasis * (localRot * localPos);
  vec3 rotatedNormal = normalize(surfaceBasis * (localRot * normal));
  vec3 macroNormal = normalize(mix(outward, rotatedNormal, 0.56));
  vec3 worldPos = instPos + rotatedPos;

  float outerShell = smoothstep(0.55, 1.18, bestScore);
  float occlusion = clamp(1.0 - localDensity * 0.50 + outerShell * 0.38, 0.04, 1.0);
  float sunLight = exp(-shadowAcc * 1.38);

  // Undercut shadow bias (lower base sits in deep velvety darkness like the reference)
  float verticalGrad = smoothstep(-1.75, 1.35, instPos.y);
  sunLight *= mix(0.26, 1.14, verticalGrad);

  occlusion = clamp(occlusion + energy * 0.28, 0.05, 1.0);
  sunLight = clamp(sunLight + energy * 0.24, 0.04, 1.15);

  vWorldPos = worldPos;
  vWorldNormal = macroNormal;
  vTip = aTip;
  vEnergy = energy;
  vSeed = aSeed.z;
  vOcclusion = occlusion;
  vSunLight = sunLight;

  gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
}
`;

export const FLORET_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3 uColorCore;
uniform vec3 uColorMid;
uniform vec3 uColorBright;
uniform vec3 uColorRim;
uniform vec3 uBgColor;

varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying float vTip;
varying float vEnergy;
varying float vSeed;
varying float vOcclusion;
varying float vSunLight;

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }

  vec3 V = normalize(cameraPosition - vWorldPos);
  vec3 L = normalize(vec3(0.32, 0.78, 0.54));
  vec3 Lfill = normalize(vec3(-0.65, 0.25, 0.65));

  float NdotL = dot(N, L);
  float wrapDiffuse = clamp((NdotL + 0.52) / 1.52, 0.0, 1.0);
  float fillDiffuse = clamp((dot(N, Lfill) + 0.4) / 1.4, 0.0, 1.0);

  float lit = wrapDiffuse * vSunLight * 0.92 + fillDiffuse * vOcclusion * 0.24;
  lit = clamp(lit * mix(0.45, 1.18, vOcclusion), 0.0, 1.2);

  float tipFactor = pow(vTip, 1.15);
  float tonal = clamp(lit * (0.72 + tipFactor * 0.42) + (vSeed - 0.5) * 0.09, 0.0, 1.15);

  vec3 col = mix(uColorCore, uColorMid, smoothstep(0.04, 0.48, tonal));
  col = mix(col, uColorBright, smoothstep(0.42, 0.95, tonal));

  // Subsurface scattering & feathery Fresnel rim glow on sunlit outer petal tips
  float fresnel = pow(1.0 - max(dot(N, V), 0.0), 2.2);
  float backLight = pow(clamp(dot(V, -L) * 0.5 + 0.5, 0.0, 1.0), 2.0);
  float rimMask = (fresnel * 0.72 + backLight * 0.28) * tipFactor * (0.32 + vSunLight * 0.85) * vOcclusion;
  col = mix(col, uColorRim, clamp(rimMask * 0.92 + vEnergy * tipFactor * 0.22, 0.0, 0.9));

  // Subtle depth atmospheric softness
  float depthFade = smoothstep(-2.4, 2.2, vWorldPos.z);
  col = mix(mix(col, uBgColor, 0.14), col, depthFade);

  // Plush base micro-contrast
  col *= mix(0.68, 1.04, tipFactor * 0.65 + 0.35);

  gl_FragColor = vec4(col, 1.0);
}
`;
