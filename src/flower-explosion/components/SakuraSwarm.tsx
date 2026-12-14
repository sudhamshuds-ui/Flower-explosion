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
  lobeIndex: number;
  homeOffset: THREE.Vector3;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  angVel: THREE.Vector3;
  baseScale: number;
  age: number;
  maxLife: number;
  phase: number;
  spawnSeq: number;
}

// Five overlapping cumulus-like sakura cloud centers spanning the 16:9 box
const CLOUD_LOBES: Array<{ center: [number, number, number]; radius: number }> = [
  { center: [-2.35, 0.25, 0.12], radius: 1.35 },
  { center: [-0.85, 0.68, -0.18], radius: 1.48 },
  { center: [0.42, -0.22, 0.22], radius: 1.55 },
  { center: [1.85, 0.48, -0.14], radius: 1.42 },
  { center: [2.45, -0.58, 0.16], radius: 1.25 },
];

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
const _tmpTarget = new THREE.Vector3();

/** Smooth 3D curl-like air current for billowing sakura clouds */
function sampleAirCurrent(
  x: number,
  y: number,
  z: number,
  t: number,
  out: THREE.Vector3,
) {
  const vx =
    Math.sin(y * 0.85 + t * 0.52) * 0.48 +
    Math.cos(z * 1.25 - t * 0.42) * 0.28 +
    Math.sin((x + y) * 0.48 + t * 0.3) * 0.18;
  const vy =
    Math.cos(x * 0.78 - t * 0.46) * 0.42 +
    Math.sin(z * 1.1 + t * 0.36) * 0.22 -
    0.08;
  const vz =
    Math.sin(x * 0.92 + t * 0.4) * 0.36 +
    Math.cos(y * 1.05 - t * 0.45) * 0.3;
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

    const baseColors = new Float32Array(maxPool * 3);
    const tipColors = new Float32Array(maxPool * 3);
    const meta = new Float32Array(maxPool * 2);

    for (let i = 0; i < maxPool; i++) {
      const shade = SAKURA_SHADES[i % SAKURA_SHADES.length];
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

  const petalsRef = useRef<PetalState[]>([]);
  const spawnSeqRef = useRef(1);
  const lastBurstIdRef = useRef(-1);
  const prevPointerRef = useRef(new THREE.Vector3());
  const smoothPointerVelRef = useRef(new THREE.Vector3());
  const lastEmitPosRef = useRef(new THREE.Vector3());
  const wasPointerActiveRef = useRef(false);

  if (petalsRef.current.length === 0) {
    const list: PetalState[] = [];
    for (let i = 0; i < maxPool; i++) {
      const isAmbient = i < PETAL_CONFIG.ambientCount;
      const lobeIndex = i % CLOUD_LOBES.length;
      const lobe = CLOUD_LOBES[lobeIndex];

      // Dense puffy cloud core + airy outer wisps
      const theta = Math.random() * Math.PI * 2;
      const cosPhi = Math.random() * 2 - 1;
      const sinPhi = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
      const r = lobe.radius * Math.pow(Math.random(), 0.62);

      const ox = sinPhi * Math.cos(theta) * r * 1.15;
      const oy = cosPhi * r * 0.88;
      const oz = sinPhi * Math.sin(theta) * Math.min(r * 0.58, container.depth * 0.38);

      const px = THREE.MathUtils.clamp(
        lobe.center[0] + ox,
        -container.width * 0.45,
        container.width * 0.45,
      );
      const py = THREE.MathUtils.clamp(
        lobe.center[1] + oy,
        -container.height * 0.45,
        container.height * 0.45,
      );
      const pz = THREE.MathUtils.clamp(
        lobe.center[2] + oz,
        -container.depth * 0.42,
        container.depth * 0.42,
      );

      list.push({
        active: isAmbient,
        isAmbient,
        lobeIndex,
        homeOffset: new THREE.Vector3(ox, oy, oz),
        pos: new THREE.Vector3(px, py, pz),
        vel: new THREE.Vector3(
          (Math.random() - 0.5) * 0.35,
          (Math.random() - 0.5) * 0.3,
          (Math.random() - 0.5) * 0.25,
        ),
        rot: new THREE.Euler(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        ),
        angVel: new THREE.Vector3(
          (Math.random() - 0.5) * 1.3,
          (Math.random() - 0.5) * 1.3,
          (Math.random() - 0.5) * 1.1,
        ),
        baseScale: 0.68 + Math.random() * 0.68,
        age: isAmbient ? 1.5 + Math.random() * 2.0 : 0,
        maxLife: 999,
        phase: Math.random() * Math.PI * 2,
        spawnSeq: isAmbient ? 0 : spawnSeqRef.current++,
      });
    }
    petalsRef.current = list;
  }

  /** Spawns a billowing cloud burst of N petals around a 3D origin */
  const spawnBurstAt = (
    origin: THREE.Vector3,
    count: number,
    speedMin: number,
    speedMax: number,
    spreadRadius: number,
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

        const jitterR = Math.pow(Math.random(), 0.7) * spreadRadius;
        p.pos.set(
          THREE.MathUtils.clamp(
            origin.x + dx * jitterR,
            -container.width * 0.47,
            container.width * 0.47,
          ),
          THREE.MathUtils.clamp(
            origin.y + dy * jitterR,
            -container.height * 0.47,
            container.height * 0.47,
          ),
          THREE.MathUtils.clamp(
            origin.z + dz * jitterR * 0.65,
            -container.depth * 0.42,
            container.depth * 0.42,
          ),
        );

        const speed = speedMin + Math.random() * (speedMax - speedMin);
        p.vel.set(dx * speed, dy * speed + 0.18, dz * speed * 0.6);
        if (inheritVel) {
          p.vel.addScaledVector(inheritVel, 0.18);
        }

        p.rot.set(
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
          Math.random() * Math.PI * 2,
        );
        p.angVel.set(
          (Math.random() - 0.5) * 4.2,
          (Math.random() - 0.5) * 4.2,
          (Math.random() - 0.5) * 3.5,
        );
        p.baseScale = 0.62 + Math.random() * 0.72;
        p.age = 0;
        p.maxLife = 4.8 + Math.random() * 3.0;
        p.phase = Math.random() * Math.PI * 2;
        p.active = true;
        p.spawnSeq = spawnSeqRef.current++;
        spawned++;
      }
    }
  };

  // Dramatic click / tap sakura cloud explosion
  useEffect(() => {
    if (!burstEvent || burstEvent.id === lastBurstIdRef.current) return;
    lastBurstIdRef.current = burstEvent.id;

    const origin = new THREE.Vector3(...burstEvent.position);
    const petals = petalsRef.current;

    // 1. Billowing radial shockwave + swirl on existing petals
    for (let i = 0; i < maxPool; i++) {
      const p = petals[i];
      if (!p.active) continue;
      _tmpDelta.subVectors(p.pos, origin);
      const dist = _tmpDelta.length();
      const falloff = Math.max(0, 1 - dist / 4.8);
      if (falloff > 0.001) {
        _tmpDir.copy(_tmpDelta).divideScalar(dist + 0.1);
        const impulse = (2.8 + Math.random() * 2.0) * falloff * burstEvent.strength;
        p.vel.addScaledVector(_tmpDir, impulse);
        p.vel.x += -_tmpDir.y * impulse * 0.35;
        p.vel.y += (_tmpDir.x * 0.35 + 0.25) * impulse;
        p.vel.z += (Math.random() - 0.5) * impulse * 0.55;
        p.angVel.x += (Math.random() - 0.5) * 5.5 * falloff;
        p.angVel.y += (Math.random() - 0.5) * 5.5 * falloff;
        p.angVel.z += (Math.random() - 0.5) * 4.8 * falloff;
      }
    }

    // 2. Unleash a lush billowing cloud of 185 fresh sakura petals
    spawnBurstAt(origin, PETAL_CONFIG.clickBurstCount, 1.4, 4.2, 0.55);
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

    // 1. Track smoothed cursor velocity & emit rich trailing hover petal clouds
    if (ptrActive) {
      if (!wasPointerActiveRef.current) {
        prevPointerRef.current.copy(ptrPos);
        lastEmitPosRef.current.copy(ptrPos);
        wasPointerActiveRef.current = true;
        // Soft cloud bloom on entering the 16:9 box
        spawnBurstAt(ptrPos, 32, 0.45, 1.45, 0.48);
      } else {
        _tmpVel
          .subVectors(ptrPos, prevPointerRef.current)
          .divideScalar(Math.max(dt, 0.008));
        if (_tmpVel.length() > 14) _tmpVel.setLength(14);
        smoothPointerVelRef.current.lerp(_tmpVel, 0.28);
        prevPointerRef.current.copy(ptrPos);

        const moved = ptrPos.distanceTo(lastEmitPosRef.current);
        if (moved >= PETAL_CONFIG.hoverEmitDistance) {
          spawnBurstAt(
            ptrPos,
            PETAL_CONFIG.hoverEmitCount,
            0.35,
            1.15,
            0.46,
            smoothPointerVelRef.current,
          );
          lastEmitPosRef.current.copy(ptrPos);
        }
      }
    } else {
      smoothPointerVelRef.current.multiplyScalar(0.86);
      wasPointerActiveRef.current = false;
    }

    // 2. Count active petals & compute excess pressure for invisible scale-down drain
    let activeCount = 0;
    for (let i = 0; i < maxPool; i++) {
      if (petals[i].active) activeCount++;
    }
    const excess = Math.max(0, activeCount - PETAL_CONFIG.softCap);

    // Confined 16:9 invisible wall bounds
    const halfW = container.width * 0.5 - 0.14;
    const halfH = container.height * 0.5 - 0.14;
    const halfD = container.depth * 0.5 - 0.12;

    const ptrSpeed = smoothPointerVelRef.current.length();
    if (ptrSpeed > 0.001) {
      _tmpPtrDir.copy(smoothPointerVelRef.current).divideScalar(ptrSpeed);
    } else {
      _tmpPtrDir.set(0, 1, 0);
    }

    // 3. Step cloud physics, gentle hover flow, wall collisions, and smooth scale-down drain
    for (let i = 0; i < maxPool; i++) {
      const p = petals[i];
      if (!p.active) {
        _dummyMatrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      // Natural aging + smooth accelerated drain on oldest excess petals
      let ageRate = 1.0;
      if (!p.isAmbient && excess > 0) {
        const recency = Math.max(0, spawnSeqRef.current - p.spawnSeq);
        const ageBias = recency > PETAL_CONFIG.softCap * 0.55 ? 2.0 : 1.0;
        ageRate = 1.0 + excess * 0.0075 * ageBias;
      }
      p.age += dt * ageRate;

      if (!p.isAmbient && p.age >= p.maxLife) {
        p.active = false;
        _dummyMatrix.makeScale(0, 0, 0);
        mesh.setMatrixAt(i, _dummyMatrix);
        continue;
      }

      // Ambient billowing curl air current
      sampleAirCurrent(p.pos.x, p.pos.y, p.pos.z, elapsed + p.phase * 0.18, _tmpVel);
      p.vel.addScaledVector(_tmpVel, 1.05 * dt);

      // Soft cloud-lobe cohesion for ambient petals so they read as drifting sakura clouds
      if (p.isAmbient) {
        const lobe = CLOUD_LOBES[p.lobeIndex];
        const driftX = Math.sin(elapsed * 0.24 + p.lobeIndex * 1.7) * 0.42;
        const driftY = Math.cos(elapsed * 0.21 + p.lobeIndex * 2.1) * 0.28;
        _tmpTarget.set(
          lobe.center[0] + driftX + p.homeOffset.x,
          lobe.center[1] + driftY + p.homeOffset.y,
          lobe.center[2] + p.homeOffset.z,
        );
        _tmpDelta.subVectors(_tmpTarget, p.pos);
        p.vel.addScaledVector(_tmpDelta, 0.46 * dt);
      } else {
        // Very gentle Z centering so spawned clouds stay nicely within the box depth
        p.vel.z -= p.pos.z * 0.16 * dt;
      }

      // Gentle, silky cursor hover flow (soft wake + delicate curl + subtle parting)
      if (ptrActive) {
        _tmpDelta.subVectors(p.pos, ptrPos);
        const dist = Math.hypot(_tmpDelta.x, _tmpDelta.y, _tmpDelta.z * 0.65);
        const hoverRadius = 2.35;
        if (dist < hoverRadius) {
          const falloff = 1 - dist / hoverRadius;
          const falloffSq = falloff * falloff;
          _tmpDir.copy(_tmpDelta).divideScalar(dist + 0.08);

          // Soft air-stream flow following cursor motion
          p.vel.addScaledVector(smoothPointerVelRef.current, falloffSq * 0.42 * dt * 7.0);

          // Delicate vortex curl around cursor trajectory
          _tmpVortex.crossVectors(_tmpDir, _tmpPtrDir);
          p.vel.addScaledVector(
            _tmpVortex,
            falloff * (0.45 + ptrSpeed * 0.16) * dt * 3.0,
          );

          // Subtle cushion parting (never flings petals violently)
          p.vel.addScaledVector(_tmpDir, falloffSq * (0.52 + ptrSpeed * 0.08) * dt * 2.8);

          // Soft fluttering spin torque
          p.angVel.x += _tmpVortex.x * falloff * 2.4 * dt;
          p.angVel.y += _tmpVortex.y * falloff * 2.4 * dt;
          p.angVel.z += (ptrSpeed * 0.14 + 0.5) * falloff * dt * (p.phase > Math.PI ? 1 : -1);
        }
      }

      // Silky aerodynamic drag
      const linearDrag = Math.exp(-1.75 * dt);
      p.vel.multiplyScalar(linearDrag);

      const speed = p.vel.length();
      if (speed > 7.5) {
        p.vel.multiplyScalar(7.5 / speed);
      }

      p.pos.addScaledVector(p.vel, dt);

      // Soft physical collisions with all 6 invisible 16:9 walls
      const restitution = 0.52;
      if (p.pos.x < -halfW) {
        p.pos.x = -halfW;
        if (p.vel.x < 0) {
          p.vel.x = -p.vel.x * restitution;
          p.angVel.z -= p.vel.y * 0.45;
        }
      } else if (p.pos.x > halfW) {
        p.pos.x = halfW;
        if (p.vel.x > 0) {
          p.vel.x = -p.vel.x * restitution;
          p.angVel.z += p.vel.y * 0.45;
        }
      }

      if (p.pos.y < -halfH) {
        p.pos.y = -halfH;
        if (p.vel.y < 0) {
          p.vel.y = -p.vel.y * restitution + 0.12;
          p.angVel.x += p.vel.z * 0.55;
        }
      } else if (p.pos.y > halfH) {
        p.pos.y = halfH;
        if (p.vel.y > 0) {
          p.vel.y = -p.vel.y * restitution;
          p.angVel.x -= p.vel.z * 0.55;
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

      // Organic 3D tumbling & gentle flutter
      const angDrag = Math.exp(-1.45 * dt);
      p.angVel.multiplyScalar(angDrag);
      p.rot.x += (p.angVel.x + Math.sin(elapsed * 1.3 + p.phase) * 0.42) * dt;
      p.rot.y += (p.angVel.y + Math.cos(elapsed * 1.1 + p.phase) * 0.46) * dt;
      p.rot.z += (p.angVel.z + Math.sin(elapsed * 0.9 + p.phase * 1.3) * 0.32) * dt;

      // Smooth scale-in (0 -> 1 over 0.3s) & natural invisible scale-down drain (1 -> 0 over final 1.1s)
      let lifeScale = 1.0;
      if (!p.isAmbient) {
        const enterDur = 0.3;
        const exitDur = 1.1;
        if (p.age < enterDur) {
          const t = p.age / enterDur;
          lifeScale = 1 - Math.pow(1 - t, 3);
        } else if (p.age > p.maxLife - exitDur) {
          const t = Math.max(0, (p.maxLife - p.age) / exitDur);
          lifeScale = t * t * (3 - 2 * t);
        }
      } else if (p.age < 0.65) {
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
