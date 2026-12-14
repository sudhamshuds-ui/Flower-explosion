import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { PETAL_CONFIG, SAKURA_SHADES } from '../config';
import { createSakuraPetalGeometry } from '../geometry/sakuraPetalGeometry';
import { createSakuraPetalMaterial } from '../materials/sakuraPetalMaterial';
import type { BurstEvent, ContainerDimensions } from '../types';

interface SakuraSwarmProps {
  container: ContainerDimensions;
  pointerWorldRef: React.MutableRefObject<THREE.Vector3>;
  pointerActiveRef: React.MutableRefObject<boolean>;
  burstEvent: BurstEvent | null;
}

interface PetalState {
  active: boolean;
  isAmbient: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  baseScale: number;
  age: number;
  maxLife: number;
  phase: number;
  /** Monotonic spawn order so oldest excess petals drain first */
  spawnSeq: number;
}

// Reusable scratch objects (zero GC allocations inside useFrame)
const _dummyMatrix = new THREE.Matrix4();
const _dummyQuat = new THREE.Quaternion();
const _dummyScale = new THREE.Vector3();
const _zeroScale = new THREE.Vector3(0, 0, 0);
const _tmpVel = new THREE.Vector3();
const _tmpDelta = new THREE.Vector3();
const _tmpDir = new THREE.Vector3();
const _tmpVortex = new THREE.Vector3();
const _tmpPtrDir = new THREE.Vector3();

/** Smooth, divergence-free 3D curl-like ambient air current */
function sampleAirCurrent(
  x: number,
  y: number,
  z: number,
  t: number,
  out: THREE.Vector3,
) {
  const vx =
    Math.sin(y * 0.92 + t * 0.62) * 0.62 +
    Math.cos(z * 1.35 - t * 0.48) * 0.34 +
    Math.sin((x + y) * 0.55 + t * 0.35) * 0.22;
  const vy =
    Math.cos(x * 0.85 - t * 0.54) * 0.52 +
    Math.sin(z * 1.18 + t * 0.42) * 0.28 -
    0.14; // Very gentle natural petal float/drift
  const vz =
    Math.sin(x * 1.05 + t * 0.46) * 0.44 +
    Math.cos(y * 1.15 - t * 0.52) * 0.36;
  out.set(vx, vy, vz);
}

export function SakuraSwarm({
  container,
  pointerWorldRef,
  pointerActiveRef,
  burstEvent,
}: SakuraSwarmProps) {
  const meshRef = useRef<THREE.InstancedMesh>(null);
  const maxPool = PETAL_CONFIG.maxPool;

  const { geometry, material } = useMemo(() => {
    const geo = createSakuraPetalGeometry();

    // Per-instance botanical color & flutter metadata
    const baseColors = new Float32Array(maxPool * 3);
    const tipColors = new Float32Array(maxPool * 3);
    const meta = new Float32Array(maxPool * 2);

    for (let i = 0; i < maxPool; i++) {
      const shade = SAKURA_SHADES[i % SAKURA_SHADES.length];
      // Slight per-petal organic tint jitter
      const jitter = (Math.random() - 0.5) * 0.05;
      baseColors[i * 3 + 0] = THREE.MathUtils.clamp(shade.base[0] + jitter, 0, 1);
      baseColors[i * 3 + 1] = THREE.MathUtils.clamp(shade.base[1] + jitter * 0.6, 0, 1);
      baseColors[i * 3 + 2] = THREE.MathUtils.clamp(shade.base[2] + jitter * 0.6, 0, 1);

      tipColors[i * 3 + 0] = shade.tip[0];
      tipColors[i * 3 + 1] = THREE.MathUtils.clamp(shade.tip[1] + jitter * 0.4, 0, 1);
      tipColors[i * 3 + 2] = THREE.MathUtils.clamp(shade.tip[2] + jitter * 0.4, 0, 1);

      meta[i * 2 + 0] = Math.random();
      meta[i * 2 + 1] = Math.random();
    }

    geo.setAttribute('aColorBase', new THREE.InstancedBufferAttribute(baseColors, 3));
    geo.setAttribute('aColorTip', new THREE.InstancedBufferAttribute(tipColors, 3));
    geo.setAttribute('aPetalMeta', new THREE.InstancedBufferAttribute(meta, 2));

    const mat = createSakuraPetalMaterial();
    return { geometry: geo, material: mat };
  }, [maxPool]);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);

  // Initialize petal pool with a few graceful default clusters flowing in the box
  const petalsRef = useRef<PetalState[]>([]);
  const spawnSeqRef = useRef(1);
  const lastBurstIdRef = useRef(-1);
  const prevPointerRef = useRef(new THREE.Vector3());
  const smoothPointerVelRef = useRef(new THREE.Vector3());
  const lastEmitPosRef = useRef(new THREE.Vector3());
  const wasPointerActiveRef = useRef(false);

  if (petalsRef.current.length === 0) {
    const clusterCenters: Array<[number, number, number]> = [
      [-0.75, 0.85, 0.12],
      [0.65, -0.35, -0.14],
      [-0.25, -1.15, 0.18],
    ];

    const list: PetalState[] = [];
    for (let i = 0; i < maxPool; i++) {
      const isAmbient = i < PETAL_CONFIG.ambientCount;
      const cluster = clusterCenters[i % clusterCenters.length];

      // Organic spread around each default cluster inside the invisible box
      const angle = Math.random() * Math.PI * 2;
      const rad = 0.25 + Math.pow(Math.random(), 0.7) * 1.25;
      const px = THREE.MathUtils.clamp(
        cluster[0] + Math.cos(angle) * rad,
        -container.width * 0.42,
        container.width * 0.42,
      );
      const py = THREE.MathUtils.clamp(
        cluster[1] + Math.sin(angle) * rad * 1.1,
        -container.height * 0.42,
        container.height * 0.42,
      );
      const pz = THREE.MathUtils.clamp(
        cluster[2] + (Math.random() - 0.5) * container.depth * 0.65,
        -container.depth * 0.42,
        container.depth * 0.42,
      );

      list.push({
        active: isAmbient,
        isAmbient,
        pos: new THREE.Vector3(px, py, pz),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.55,
          (Math.random() - 0.5) * 0.45,
          (Math.random() - 0.5) * 0.35,
        ),
        rot: new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        ),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.4,
          (Math.random() - 0.5) * 1.2,
        ),
        baseScale: 0.78 + Math.random() * 0.64,
        age: isAmbient ? 1.5 + Math.random() * 2.0 : 0,
        maxLife: 999,
        phase: Math.random() * Math.PI * 2,
        spawnSeq: isAmbient ? 0 : spawnSeqRef.current++,
      });
    }
    petalsRef.current = list;
  }

  /** Helper to spawn N temporary petals around a 3D origin with burst velocity */
  const spawnBurstAt = (
    origin: THREE.Vector3,
    count: number,
    speedMin: number,
    speedMax: number,
    inheritVel?: THREE.Vector3,
  ) => {
    const petals = petalsRef.current;
    let spawned = 0;

    for (let i = PETAL_CONFIG.ambientCount; i < maxPool && spawned < count; i++) {
      const p = petals[i];
      if (!p.active) {
        const theta = Math.random() * Math.PI * 2;
        const cosPhi = Math.random() * 2 - 1;
        const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const dx = sinPhi * Math.cos(theta);
        const dy = cosPhi;
        const dz = sinPhi * Math.sin(theta);

        const jitterR = 0.08 + Math.random() * 0.24;
        p.pos.set(
          THREE.MathUtils.clamp(
            origin.x + dx * jitterR,
            -container.width * 0.46,
            container.width * 0.46,
          ),
          THREE.MathUtils.clamp(
            origin.y + dy * jitterR,
            -container.height * 0.46,
            container.height * 0.46,
          ),
          THREE.MathUtils.clamp(
            origin.z + dz * jitterR * 0.65,
            -container.depth * 0.42,
            container.depth * 0.42,
          ),
        );

        const speed = speedMin + Math.random() * (speedMax - speedMin);
        p.vel.set(dx * speed, dy * speed + 0.35, dz * speed * 0.65);
        if (inheritVel) {
          p.vel.addScaledVector(inheritVel, 0.32);
        }

        p.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        p.angVel.set(
          (Math.random() - 0.5) * 5.2,
          (Math.random() - 0.5) * 5.2,
          (Math.random() - 0.5) * 4.2,
        );
        p.baseScale = 0.72 + Math.random() * 0.68;
        p.age = 0;
        p.maxLife = 4.6 + Math.random() * 2.8;
        p.phase = Math.random() * Math.PI * 2;
        p.active = true;
        p.spawnSeq = spawnSeqRef.current++;
        spawned++;
      }
    }
  };

  // Trigger dramatic click/tap explosion
  useEffect(() => {
    if (!burstEvent || burstEvent.id === lastBurstIdRef.current) return;
    lastBurstIdRef.current = burstEvent.id;

    const origin = new THREE.Vector3(...burstEvent.position);
    const petals = petalsRef.current;

    // 1. Blast all existing active petals radially outward with swirling curl impulse
    for (let i = 0; i < maxPool; i++) {
      const p = petals[i];
      if (!p.active) continue;
      _tmpDelta.subVectors(p.pos, origin);
      const dist = _tmpDelta.length();
      const falloff = Math.max(0, 1 - dist / 4.2);
      if (falloff > 0.001) {
        _tmpDir.copy(_tmpDelta).divideScalar(dist + 0.08);
        const impulse = (3.8 + Math.random() * 2.4) * falloff * burstEvent.strength;
        p.vel.addScaledVector(_tmpDir, impulse);
        // Swirling lift & spin
        p.vel.x += -_tmpDir.y * impulse * 0.38;
        p.vel.y += (_tmpDir.x * 0.38 + 0.32) * impulse;
        p.vel.z += (Math.random() - 0.5) * impulse * 0.65;
        p.angVel.x += (Math.random() - 0.5) * 7.0 * falloff;
        p.angVel.y += (Math.random() - 0.5) * 7.0 * falloff;
        p.angVel.z += (Math.random() - 0.5) * 6.0 * falloff;
      }
    }

    // 2. Spawn a rich radial burst of fresh sakura petals at the click point
    spawnBurstAt(origin, PETAL_CONFIG.clickBurstCount, 2.2, 5.4);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [burstEvent]);

  useFrame((state, delta) => {
    const mesh = meshRef.current;
    if (!mesh) return;

    const dt = Math.min(delta, 0.033);
    const elapsed = state.clock.elapsedTime;
    material.uniforms.uTime.value = elapsed;

    const petals = petalsRef.current;
    const ptrActive = pointerActiveRef.current;
    const ptrPos = pointerWorldRef.current;

    // 1. Pointer velocity + hover burst emission inside the invisible box
    if (ptrActive) {
      if (!wasPointerActiveRef.current) {
        prevPointerRef.current.copy(ptrPos);
        lastEmitPosRef.current.copy(ptrPos);
        wasPointerActiveRef.current = true;
        // Immediate welcoming flutter burst on entering the invisible box
        spawnBurstAt(ptrPos, 8, 1.0, 2.6);
      } else {
        _tmpVel
          .subVectors(ptrPos, prevPointerRef.current)
          .divideScalar(Math.max(dt, 0.008));
        if (_tmpVel.length() > 22) _tmpVel.setLength(22);
        smoothPointerVelRef.current.lerp(_tmpVel, 0.38);
        prevPointerRef.current.copy(ptrPos);

        const moved = ptrPos.distanceTo(lastEmitPosRef.current);
        if (moved >= PETAL_CONFIG.hoverEmitDistance) {
          spawnBurstAt(
            ptrPos,
            PETAL_CONFIG.hoverEmitCount,
            0.75,
            2.1,
            smoothPointerVelRef.current,
          );
          lastEmitPosRef.current.copy(ptrPos);
        }
      }
    } else {
      smoothPointerVelRef.current.multiplyScalar(0.86);
      wasPointerActiveRef.current = false;
    }

    // 2. Count active petals & find excess pressure for natural invisible draining
    let activeCount = 0;
    for (let i = 0; i < maxPool; i++) {
      if (petals[i].active) activeCount++;
    }
    const excess = Math.max(0, activeCount - PETAL_CONFIG.softCap);

    // Inner collision bounds inside the invisible portrait box
    const halfW = container.width * 0.5 - 0.22;
    const halfH = container.height * 0.5 - 0.22;
    const halfD = container.depth * 0.5 - 0.16;

    const ptrSpeed = smoothPointerVelRef.current.length();
    if (ptrSpeed > 0.001) {
      _tmpPtrDir.copy(smoothPointerVelRef.current).divideScalar(ptrSpeed);
    } else {
      _tmpPtrDir.set(0, 1, 0);
    }

    // 3. Step physics, hover advection, wall collisions, and scale-down drain
    for (let i = 0; i < maxPool; i++) {
      const p = petals[i];
      if (!p.active) {
        _dummyMatrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      // Advance age; gently accelerate drain on oldest excess non-ambient petals
      let ageRate = 1.0;
      if (!p.isAmbient && excess > 0) {
        // Older petals drain smoothly first so new hover/click bursts stay vibrant
        const recency = Math.max(0, spawnSeqRef.current - p.spawnSeq);
        const ageBias = recency > PETAL_CONFIG.softCap * 0.65 ? 1.85 : 1.0;
        ageRate = 1.0 + excess * 0.032 * ageBias;
      }
      p.age += dt * ageRate;

      if (!p.isAmbient && p.age >= p.maxLife) {
        p.active = false;
        _dummyMatrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      // Ambient 3D curl-like air current + delicate leaf flutter
      sampleAirCurrent(p.pos.x, p.pos.y, p.pos.z, elapsed + p.phase * 0.2, _tmpVel);
      p.vel.addScaledVector(_tmpVel, 1.35 * dt);

      // Very gentle centering pull so ambient clusters stay gracefully balanced
      p.vel.x -= p.pos.x * 0.06 * dt;
      p.vel.y -= p.pos.y * 0.045 * dt;
      p.vel.z -= p.pos.z * 0.18 * dt;

      // Interactive cursor hover flow (fluid wake + vortex swirl + soft parting)
      if (ptrActive) {
        _tmpDelta.subVectors(p.pos, ptrPos);
        const dist = Math.hypot(_tmpDelta.x, _tmpDelta.y, _tmpDelta.z * 0.65);
        const hoverRadius = 2.05;
        if (dist < hoverRadius) {
          const falloff = 1 - dist / hoverRadius;
          const falloffSq = falloff * falloff;
          _tmpDir.copy(_tmpDelta).divideScalar(dist + 0.05);

          // Follow cursor air stream smoothly
          p.vel.addScaledVector(smoothPointerVelRef.current, falloffSq * 1.45 * dt * 10.0);

          // Vortex curl around cursor motion
          _tmpVortex.crossVectors(_tmpDir, _tmpPtrDir);
          p.vel.addScaledVector(
            _tmpVortex,
            falloff * (1.1 + ptrSpeed * 0.45) * dt * 5.2,
          );

          // Soft radial parting so petals part & flutter gracefully around cursor
          p.vel.addScaledVector(_tmpDir, falloffSq * (1.8 + ptrSpeed * 0.28) * dt * 5.0);

          // Impart organic fluttering spin torque
          p.angVel.x += _tmpVortex.x * falloff * 5.5 * dt;
          p.angVel.y += _tmpVortex.y * falloff * 5.5 * dt;
          p.angVel.z += (ptrSpeed * 0.35 + 1.2) * falloff * dt * (p.phase > Math.PI ? 1 : -1);
        }
      }

      // Aerodynamic drag (smooth silky motion, zero jitter)
      const linearDrag = Math.exp(-1.55 * dt);
      p.vel.multiplyScalar(linearDrag);

      const speed = p.vel.length();
      if (speed > 9.5) {
        p.vel.multiplyScalar(9.5 / speed);
      }

      // Integrate position
      p.pos.addScaledVector(p.vel, dt);

      // Soft physical collisions with all 6 invisible container walls
      const restitution = 0.56;
      if (p.pos.x < -halfW) {
        p.pos.x = -halfW;
        if (p.vel.x < 0) {
          p.vel.x = -p.vel.x * restitution;
          p.angVel.z -= p.vel.y * 0.6;
        }
      } else if (p.pos.x > halfW) {
        p.pos.x = halfW;
        if (p.vel.x > 0) {
          p.vel.x = -p.vel.x * restitution;
          p.angVel.z += p.vel.y * 0.6;
        }
      }

      if (p.pos.y < -halfH) {
        p.pos.y = -halfH;
        if (p.vel.y < 0) {
          p.vel.y = -p.vel.y * restitution + 0.18;
          p.angVel.x += p.vel.z * 0.7;
        }
      } else if (p.pos.y > halfH) {
        p.pos.y = halfH;
        if (p.vel.y > 0) {
          p.vel.y = -p.vel.y * restitution;
          p.angVel.x -= p.vel.z * 0.7;
        }
      }

      if (p.pos.z < -halfD) {
        p.pos.z = -halfD;
        if (p.vel.z < 0) {
          p.vel.z = -p.vel.z * restitution;
        }
      } else if (p.pos.z > halfD) {
        p.pos.z = halfD;
        if (p.vel.z > 0) {
          p.vel.z = -p.vel.z * restitution;
        }
      }

      // Integrate organic 3D tumbling & gentle flutter oscillation
      const angDrag = Math.exp(-1.35 * dt);
      p.angVel.multiplyScalar(angDrag);
      p.rot.x += (p.angVel.x + Math.sin(elapsed * 1.4 + p.phase) * 0.45) * dt;
      p.rot.y += (p.angVel.y + Math.cos(elapsed * 1.15 + p.phase) * 0.5) * dt;
      p.rot.z += (p.angVel.z + Math.sin(elapsed * 0.95 + p.phase * 1.3) * 0.35) * dt;

      // Smooth scale-in (0 -> 1 over 0.28s) and natural scale-down drain (1 -> 0 over final 0.95s)
      let lifeScale = 1.0;
      if (!p.isAmbient) {
        const enterDur = 0.28;
        const exitDur = 0.95;
        if (p.age < enterDur) {
          const t = p.age / enterDur;
          lifeScale = 1 - Math.pow(1 - t, 3); // smooth ease-out bloom in
        } else if (p.age > p.maxLife - exitDur) {
          const t = Math.max(0, (p.maxLife - p.age) / exitDur);
          lifeScale = t * t * (3 - 2 * t); // silky smoothstep scale-down drain
        }
      } else if (p.age < 0.65) {
        // Gentle initial entrance bloom for ambient cluster
        const t = Math.min(1, p.age / 0.65);
        lifeScale = 1 - Math.pow(1 - t, 3);
      }

      const finalScale = p.baseScale * lifeScale;
      if (finalScale <= 0.002) {
        _dummyScale.copy(_zeroScale);
      } else {
        _dummyScale.setScalar(finalScale);
      }

      _dummyQuat.setFromEuler(p.rot);
      _dummyMatrix.compose(p.pos, _dummyQuat, _dummyScale);
      mesh.setMatrixAt(i, _dummyMatrix);
    }

    mesh.instanceMatrix.needsUpdate = true;
  });

  return (
    <instancedMesh
      ref={meshRef}
      args={[geometry, material, maxPool]}
      frustumCulled={false}
    />
  );
}
