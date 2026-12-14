import * as THREE from 'three';
import { STUDIO_BACKGROUND } from '../config';

const SAKURA_VERTEX_SHADER = /* glsl */ `
precision highp float;

attribute vec3 aColorBase;
attribute vec3 aColorTip;
attribute vec2 aPetalMeta;

uniform float uTime;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vColorBase;
varying vec3 vColorTip;
varying float vVariation;

void main() {
  vUv = uv;
  vColorBase = aColorBase;
  vColorTip = aColorTip;
  vVariation = aPetalMeta.y;

  // Gentle organic silk flutter near the thin outer petal tip
  vec3 localPos = position;
  float tipFlex = uv.y * uv.y;
  float flutter = sin(uTime * 3.8 + aPetalMeta.x * 6.28318 + uv.x * 2.5) * 0.012 * tipFlex;
  localPos.z += flutter;

  vec4 worldPosition = modelMatrix * instanceMatrix * vec4(localPos, 1.0);
  mat3 instNormalMat = mat3(modelMatrix * instanceMatrix);

  vWorldPos = worldPosition.xyz;
  vWorldNormal = normalize(instNormalMat * normal);

  gl_Position = projectionMatrix * viewMatrix * worldPosition;
}
`;

const SAKURA_FRAGMENT_SHADER = /* glsl */ `
precision highp float;

uniform vec3 uBgColor;

varying vec2 vUv;
varying vec3 vWorldPos;
varying vec3 vWorldNormal;
varying vec3 vColorBase;
varying vec3 vColorTip;
varying float vVariation;

void main() {
  vec3 N = normalize(vWorldNormal);
  if (!gl_FrontFacing) {
    N = -N;
  }

  vec3 V = normalize(cameraPosition - vWorldPos);

  // Exact squishy-grok soft gallery key & fill directions
  vec3 keyDir = normalize(vec3(0.30, 0.72, 0.68));
  vec3 fillDir = normalize(vec3(-0.62, 0.28, 0.72));

  // Radial base-to-edge sakura petal gradient (rich rose heart -> airy blush rim)
  vec2 fromBase = vec2((vUv.x - 0.5) * 1.15, vUv.y);
  float radial = clamp(length(fromBase), 0.0, 1.0);
  float edgeMask = smoothstep(0.18, 0.94, radial);

  // Delicate organic petal veining radiating from base
  float veinAngle = atan(vUv.x - 0.5, vUv.y + 0.08);
  float veins = sin(veinAngle * 20.0) * 0.5 + 0.5;
  float veinStrength = smoothstep(0.08, 0.65, radial) * (1.0 - smoothstep(0.75, 1.0, radial)) * 0.045;

  vec3 albedo = mix(vColorBase, vColorTip, edgeMask);
  // Subtle rose tint inside the veins + creamy translucency along outer edge
  albedo = mix(albedo, vColorBase * 0.96, veins * veinStrength);
  albedo = mix(albedo, vec3(1.0, 0.97, 0.98), smoothstep(0.84, 1.0, radial) * 0.24);

  // Soft matte-toon studio lighting (matching squishy-grok: zero harsh plastic glare, zero black mud)
  float ndotl = dot(N, keyDir) * 0.5 + 0.5;
  float shadowMask = 1.0 - smoothstep(0.18, 0.60, ndotl);
  float litBoost = smoothstep(0.64, 0.98, ndotl);
  float fillLit = clamp(dot(N, fillDir) * 0.5 + 0.5, 0.0, 1.0);

  // Warm rose-pink shadow tint instead of muddy grey/black
  vec3 shadowColor = mix(vColorBase * 0.72, vec3(0.76, 0.36, 0.48), 0.35);
  vec3 shaded = mix(albedo, shadowColor, shadowMask * 0.36);
  shaded = mix(shaded, mix(vColorTip, vec3(1.0, 0.98, 0.99), 0.35), litBoost * 0.18);
  shaded += vec3(1.0, 0.96, 0.97) * fillLit * 0.05;

  // Subsurface scattering (terminator glow + thin-petal backlit translucency)
  float ndotv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float terminatorSss = exp(-pow((ndotl - 0.38) * 3.0, 2.0));
  float backTranslucency = pow(clamp(dot(V, -keyDir) * 0.5 + 0.5, 0.0, 1.0), 1.8) * (0.35 + edgeMask * 0.65);
  vec3 sssColor = mix(vec3(1.0, 0.68, 0.76), vec3(1.0, 0.88, 0.91), edgeMask);
  shaded += sssColor * (terminatorSss * 0.12 + backTranslucency * 0.16);

  // Soft luminous Fresnel rim halo (squishy-grok signature plush glow)
  float fresnelRim = pow(1.0 - ndotv, 2.35);
  shaded = mix(shaded, vec3(1.0, 0.96, 0.97), clamp(fresnelRim * 0.42, 0.0, 0.42));

  // Subtle depth-of-field atmospheric softness toward the warm gallery wall
  float depthFade = smoothstep(-1.1, 0.9, vWorldPos.z);
  shaded = mix(mix(shaded, uBgColor, 0.18), shaded, depthFade);

  // Micro tint variation per petal
  shaded *= 0.97 + vVariation * 0.06;

  gl_FragColor = vec4(shaded, 1.0);
}
`;

export function createSakuraPetalMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader: SAKURA_VERTEX_SHADER,
    fragmentShader: SAKURA_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uBgColor: { value: new THREE.Color(STUDIO_BACKGROUND) },
    },
  });
}
