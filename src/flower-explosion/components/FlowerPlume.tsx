import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { HERO_PYRO_LOBES, PALETTES } from '../config';
import { createFloretGeometry } from '../geometry/floretGeometry';
import {
  FLORET_FRAGMENT_SHADER,
  FLORET_VERTEX_SHADER,
  POSITION_FRAGMENT_SHADER,
  SIM_VERTEX_SHADER,
  VELOCITY_FRAGMENT_SHADER,
} from '../simulation/pyroShaders';
import type { BurstEvent, SimulationParams } from '../types';

interface FlowerPlumeProps {
  params: SimulationParams;
  darkMode: boolean;
  resetSignal: number;
  burstEvent: BurstEvent | null;
  pointerWorldRef: React.MutableRefObject<THREE.Vector3>;
  pointerActiveRef: React.MutableRefObject<boolean>;
  onParticleCountReady?: (count: number) => void;
}

/** Deterministic PRNG for reproducible sculpted pyro composition */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Multi-frequency billowed turbulence for cauliflower-like pyro lobe surfaces */
function billowDisplacement(x: number, y: number, z: number): number {
  const n1 = Math.sin(x * 2.7 + y * 1.9) * Math.cos(z * 2.5 - x * 1.3);
  const n2 = Math.sin(y * 4.8 - z * 3.9) * Math.cos(x * 4.2 + y * 2.1);
  const n3 = Math.sin(z * 7.6 + x * 6.4 - y * 5.2);
  // Ridged/billowed absolute fold creates puffy lobes & tight crevices
  const puff = (1.0 - Math.abs(n1)) * 0.19 + (1.0 - Math.abs(n2)) * 0.1 + n3 * 0.04;
  return 0.84 + puff;
}

function createInitialDataTextures(size: number) {
  const count = size * size;
  const homeData = new Float32Array(count * 4);
  const posData = new Float32Array(count * 4);
  const velData = new Float32Array(count * 4);

  const rand = mulberry32(42071);

  // Build cumulative weights for the 8 pyro lobes
  const totalWeight = HERO_PYRO_LOBES.reduce((acc, l) => acc + l.weight, 0);
  const cdf: number[] = [];
  let running = 0;
  for (const lobe of HERO_PYRO_LOBES) {
    running += lobe.weight / totalWeight;
    cdf.push(running);
  }

  for (let i = 0; i < count; i++) {
    // Pick lobe
    const uLobe = rand();
    let lobeIdx = 0;
    while (lobeIdx < cdf.length - 1 && uLobe > cdf[lobeIdx]) {
      lobeIdx++;
    }
    const lobe = HERO_PYRO_LOBES[lobeIdx];

    // Uniform point on unit sphere
    const theta = rand() * Math.PI * 2;
    const cosPhi = rand() * 2 - 1;
    const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
    const dx = sinPhi * Math.cos(theta);
    const dy = cosPhi;
    const dz = sinPhi * Math.sin(theta);

    // Sculpted cauliflower billow
    const billow = billowDisplacement(
      lobe.center[0] + dx * lobe.radius,
      lobe.center[1] + dy * lobe.radius,
      lobe.center[2] + dz * lobe.radius,
    );

    // 78% plush feathery outer crust, 22% rich interior core
    const isCore = rand() < 0.22;
    const radialFraction = isCore
      ? 0.26 + 0.44 * rand()
      : 0.66 + 0.38 * Math.pow(rand(), 0.58);
    const r = lobe.radius * radialFraction * billow;

    const hx = lobe.center[0] + dx * r;
    const hy = lobe.center[1] + dy * r;
    const hz = lobe.center[2] + dz * r;

    const i4 = i * 4;
    homeData[i4 + 0] = hx;
    homeData[i4 + 1] = hy;
    homeData[i4 + 2] = hz;
    homeData[i4 + 3] = rand();

    // Start tightly clustered at pyro core so it blooms dramatically on load
    posData[i4 + 0] = hx * 0.14;
    posData[i4 + 1] = hy * 0.14 - 0.35;
    posData[i4 + 2] = hz * 0.14;
    posData[i4 + 3] = 1.0;

    // Initial outward pyro bloom velocity
    const invLen = 1.0 / (Math.hypot(hx, hy, hz) + 0.01);
    const burstSpeed = 2.6 + Math.hypot(hx, hy, hz) * 1.35;
    velData[i4 + 0] = hx * invLen * burstSpeed + (rand() - 0.5) * 0.8;
    velData[i4 + 1] = hy * invLen * burstSpeed + 0.55 + (rand() - 0.5) * 0.8;
    velData[i4 + 2] = hz * invLen * burstSpeed + (rand() - 0.5) * 0.8;
    velData[i4 + 3] = rand();
  }

  const makeTex = (data: Float32Array) => {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  };

  return {
    homeTex: makeTex(homeData),
    initPosTex: makeTex(posData),
    initVelTex: makeTex(velData),
  };
}

export function FlowerPlume({
  params,
  darkMode,
  resetSignal,
  burstEvent,
  pointerWorldRef,
  pointerActiveRef,
  onParticleCountReady,
}: FlowerPlumeProps) {
  const { gl } = useThree();

  // Adaptive density: 128x128 (16,384 florets = ~82k petals) on desktop, 96x96 on mobile
  const texSize = useMemo(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches) {
      return 96;
    }
    return 128;
  }, []);

  const count = texSize * texSize;

  useEffect(() => {
    onParticleCountReady?.(count);
  }, [count, onParticleCountReady]);

  // Float render target capability check
  const renderTargetType = useMemo(() => {
    const hasFloat =
      gl.capabilities.isWebGL2 && Boolean(gl.extensions.get('EXT_color_buffer_float'));
    return hasFloat ? THREE.FloatType : THREE.HalfFloatType;
  }, [gl]);

  // GPGPU ping-pong render targets & simulation materials
  const sim = useMemo(() => {
    const { homeTex, initPosTex, initVelTex } = createInitialDataTextures(texSize);

    const rtOpts: THREE.RenderTargetOptions = {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      format: THREE.RGBAFormat,
      type: renderTargetType,
      depthBuffer: false,
      stencilBuffer: false,
    };

    const posRTs = [
      new THREE.WebGLRenderTarget(texSize, texSize, rtOpts),
      new THREE.WebGLRenderTarget(texSize, texSize, rtOpts),
    ];
    const velRTs = [
      new THREE.WebGLRenderTarget(texSize, texSize, rtOpts),
      new THREE.WebGLRenderTarget(texSize, texSize, rtOpts),
    ];

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const quadGeo = new THREE.PlaneGeometry(2, 2);

    const velMat = new THREE.ShaderMaterial({
      vertexShader: SIM_VERTEX_SHADER,
      fragmentShader: VELOCITY_FRAGMENT_SHADER,
      uniforms: {
        uPositionTex: { value: initPosTex },
        uVelocityTex: { value: initVelTex },
        uHomeTex: { value: homeTex },
        uTime: { value: 0 },
        uDelta: { value: 0.016 },
        uTurbulence: { value: params.turbulence },
        uCursorForce: { value: params.cursorForce },
        uReturnSpeed: { value: params.returnSpeed },
        uReset: { value: 0 },
        uPointerPos: { value: new THREE.Vector3() },
        uPointerVel: { value: new THREE.Vector3() },
        uPointerActive: { value: 0 },
        uBurstPos: { value: new THREE.Vector3() },
        uBurstStrength: { value: 0 },
      },
    });

    const posMat = new THREE.ShaderMaterial({
      vertexShader: SIM_VERTEX_SHADER,
      fragmentShader: POSITION_FRAGMENT_SHADER,
      uniforms: {
        uPositionTex: { value: initPosTex },
        uVelocityTex: { value: initVelTex },
        uHomeTex: { value: homeTex },
        uDelta: { value: 0.016 },
        uReset: { value: 0 },
        uPointerPos: { value: new THREE.Vector3() },
        uPointerActive: { value: 0 },
        uBurstPos: { value: new THREE.Vector3() },
        uBurstStrength: { value: 0 },
      },
    });

    const quadMesh = new THREE.Mesh(quadGeo, velMat);
    scene.add(quadMesh);

    return {
      homeTex,
      initPosTex,
      initVelTex,
      posRTs,
      velRTs,
      scene,
      camera,
      quadGeo,
      quadMesh,
      velMat,
      posMat,
      readIdx: 0,
      initialized: false,
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [texSize, renderTargetType]);

  // Instanced floret geometry + attributes
  const instancedGeo = useMemo(() => {
    const base = createFloretGeometry();
    const geo = new THREE.InstancedBufferGeometry();
    geo.index = base.index;
    geo.attributes.position = base.attributes.position;
    geo.attributes.normal = base.attributes.normal;
    geo.attributes.aTip = base.attributes.aTip;

    const refs = new Float32Array(count * 2);
    const seeds = new Float32Array(count * 3);
    const rand = mulberry32(99173);

    for (let i = 0; i < count; i++) {
      const x = (i % texSize) + 0.5;
      const y = Math.floor(i / texSize) + 0.5;
      refs[i * 2 + 0] = x / texSize;
      refs[i * 2 + 1] = y / texSize;

      seeds[i * 3 + 0] = rand();
      seeds[i * 3 + 1] = rand();
      seeds[i * 3 + 2] = rand();
    }

    geo.setAttribute('aRef', new THREE.InstancedBufferAttribute(refs, 2));
    geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 3));
    geo.instanceCount = count;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 12);

    return geo;
  }, [count, texSize]);

  // Volumetric floral shader material
  const floretMaterial = useMemo(() => {
    const pal = PALETTES[params.palette];
    const lobeVecs = HERO_PYRO_LOBES.map(
      (l) => new THREE.Vector4(l.center[0], l.center[1], l.center[2], l.radius),
    );

    return new THREE.ShaderMaterial({
      vertexShader: FLORET_VERTEX_SHADER,
      fragmentShader: FLORET_FRAGMENT_SHADER,
      side: THREE.DoubleSide,
      uniforms: {
        uPositionTex: { value: sim.initPosTex },
        uVelocityTex: { value: sim.initVelTex },
        uHomeTex: { value: sim.homeTex },
        uLobes: { value: lobeVecs },
        uTime: { value: 0 },
        uPetalScale: { value: params.petalScale },
        uColorCore: { value: new THREE.Color(...pal.core) },
        uColorMid: { value: new THREE.Color(...pal.mid) },
        uColorBright: { value: new THREE.Color(...pal.bright) },
        uColorRim: { value: new THREE.Color(...pal.rim) },
        uBgColor: { value: new THREE.Color(darkMode ? pal.bgDark : pal.bgLight) },
      },
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sim]);

  // Dispose GPU resources on unmount
  useEffect(() => {
    return () => {
      sim.homeTex.dispose();
      sim.initPosTex.dispose();
      sim.initVelTex.dispose();
      sim.posRTs[0].dispose();
      sim.posRTs[1].dispose();
      sim.velRTs[0].dispose();
      sim.velRTs[1].dispose();
      sim.quadGeo.dispose();
      sim.velMat.dispose();
      sim.posMat.dispose();
      instancedGeo.dispose();
      floretMaterial.dispose();
    };
  }, [sim, instancedGeo, floretMaterial]);

  // Track resets, bursts, and smoothed pointer velocity
  const pendingResetRef = useRef(true);
  const lastResetSignalRef = useRef(resetSignal);
  const pendingBurstRef = useRef<{ pos: THREE.Vector3; strength: number } | null>(null);
  const lastBurstIdRef = useRef<number>(-1);
  const prevPointerRef = useRef(new THREE.Vector3());
  const smoothPointerVelRef = useRef(new THREE.Vector3());
  const hasPrevPointerRef = useRef(false);

  // Target palette colors for smooth transitions
  const targetColors = useMemo(
    () => ({
      core: new THREE.Color(),
      mid: new THREE.Color(),
      bright: new THREE.Color(),
      rim: new THREE.Color(),
      bg: new THREE.Color(),
    }),
    [],
  );

  useEffect(() => {
    if (resetSignal !== lastResetSignalRef.current) {
      lastResetSignalRef.current = resetSignal;
      pendingResetRef.current = true;
    }
  }, [resetSignal]);

  useEffect(() => {
    if (burstEvent && burstEvent.id !== lastBurstIdRef.current) {
      lastBurstIdRef.current = burstEvent.id;
      pendingBurstRef.current = {
        pos: new THREE.Vector3(...burstEvent.position),
        strength: burstEvent.strength,
      };
    }
  }, [burstEvent]);

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.04);
    const elapsed = state.clock.elapsedTime;

    // 1. Pointer velocity tracking
    const ptrActive = pointerActiveRef.current;
    const ptrPos = pointerWorldRef.current;

    if (ptrActive) {
      if (!hasPrevPointerRef.current) {
        prevPointerRef.current.copy(ptrPos);
        hasPrevPointerRef.current = true;
      }
      const instVel = new THREE.Vector3()
        .subVectors(ptrPos, prevPointerRef.current)
        .divideScalar(Math.max(dt, 0.008));
      // Clamp extreme jump velocities
      if (instVel.length() > 28) {
        instVel.setLength(28);
      }
      smoothPointerVelRef.current.lerp(instVel, 0.42);
      prevPointerRef.current.copy(ptrPos);
    } else {
      smoothPointerVelRef.current.multiplyScalar(0.85);
      hasPrevPointerRef.current = false;
    }

    // 2. Determine source textures (seed textures on first frame, then ping-pong RTs)
    const readIdx = sim.readIdx;
    const writeIdx = 1 - readIdx;
    const srcPosTex = sim.initialized ? sim.posRTs[readIdx].texture : sim.initPosTex;
    const srcVelTex = sim.initialized ? sim.velRTs[readIdx].texture : sim.initVelTex;

    const doReset = pendingResetRef.current ? 1.0 : 0.0;
    pendingResetRef.current = false;

    const burst = pendingBurstRef.current;
    pendingBurstRef.current = null;

    // 3. Velocity simulation pass
    const vUni = sim.velMat.uniforms;
    vUni.uPositionTex.value = srcPosTex;
    vUni.uVelocityTex.value = srcVelTex;
    vUni.uTime.value = elapsed;
    vUni.uDelta.value = dt;
    vUni.uTurbulence.value = params.turbulence;
    vUni.uCursorForce.value = params.cursorForce;
    vUni.uReturnSpeed.value = params.returnSpeed;
    vUni.uReset.value = doReset;
    vUni.uPointerPos.value.copy(ptrPos);
    vUni.uPointerVel.value.copy(smoothPointerVelRef.current);
    vUni.uPointerActive.value = ptrActive ? 1.0 : 0.0;

    if (burst) {
      vUni.uBurstPos.value.copy(burst.pos);
      vUni.uBurstStrength.value = burst.strength;
    } else {
      vUni.uBurstStrength.value = 0.0;
    }

    const prevRenderTarget = gl.getRenderTarget();

    sim.quadMesh.material = sim.velMat;
    gl.setRenderTarget(sim.velRTs[writeIdx]);
    gl.render(sim.scene, sim.camera);

    // 4. Position simulation pass (reads newly computed velocity)
    const pUni = sim.posMat.uniforms;
    pUni.uPositionTex.value = srcPosTex;
    pUni.uVelocityTex.value = sim.velRTs[writeIdx].texture;
    pUni.uDelta.value = dt;
    pUni.uReset.value = doReset;
    pUni.uPointerPos.value.copy(ptrPos);
    pUni.uPointerActive.value = ptrActive ? 1.0 : 0.0;
    if (burst) {
      pUni.uBurstPos.value.copy(burst.pos);
      pUni.uBurstStrength.value = burst.strength;
    } else {
      pUni.uBurstStrength.value = 0.0;
    }

    sim.quadMesh.material = sim.posMat;
    gl.setRenderTarget(sim.posRTs[writeIdx]);
    gl.render(sim.scene, sim.camera);

    gl.setRenderTarget(prevRenderTarget);

    sim.readIdx = writeIdx;
    sim.initialized = true;

    // 5. Update floral shader uniforms + smooth palette interpolation
    const pal = PALETTES[params.palette];
    targetColors.core.setRGB(...pal.core);
    targetColors.mid.setRGB(...pal.mid);
    targetColors.bright.setRGB(...pal.bright);
    targetColors.rim.setRGB(...pal.rim);
    targetColors.bg.set(darkMode ? pal.bgDark : pal.bgLight);

    const lerpAmt = 1 - Math.exp(-8.0 * dt);
    const fUni = floretMaterial.uniforms;
    fUni.uPositionTex.value = sim.posRTs[writeIdx].texture;
    fUni.uVelocityTex.value = sim.velRTs[writeIdx].texture;
    fUni.uTime.value = elapsed;
    fUni.uPetalScale.value = THREE.MathUtils.lerp(
      fUni.uPetalScale.value,
      params.petalScale,
      lerpAmt,
    );
    fUni.uColorCore.value.lerp(targetColors.core, lerpAmt);
    fUni.uColorMid.value.lerp(targetColors.mid, lerpAmt);
    fUni.uColorBright.value.lerp(targetColors.bright, lerpAmt);
    fUni.uColorRim.value.lerp(targetColors.rim, lerpAmt);
    fUni.uBgColor.value.lerp(targetColors.bg, lerpAmt);
  });

  return <mesh geometry={instancedGeo} material={floretMaterial} frustumCulled={false} />;
}
