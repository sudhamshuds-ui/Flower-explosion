import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import type { ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { PALETTES } from '../config';
import type { BurstEvent, SimulationParams } from '../types';
import { FlowerPlume } from './FlowerPlume';

interface FlowerSceneProps {
  params: SimulationParams;
  darkMode: boolean;
  resetSignal: number;
  burstEvent: BurstEvent | null;
  onTriggerBurst: (worldPos: [number, number, number], clientX?: number, clientY?: number) => void;
  onPointerInteract: () => void;
  onParticleCountReady: (count: number) => void;
}

export function FlowerScene({
  params,
  darkMode,
  resetSignal,
  burstEvent,
  onTriggerBurst,
  onPointerInteract,
  onParticleCountReady,
}: FlowerSceneProps) {
  const { scene, camera, size } = useThree();
  const pointerWorldRef = useRef(new THREE.Vector3(0, 0, 0));
  const pointerActiveRef = useRef(false);
  const pointerNdcRef = useRef(new THREE.Vector2(0, 0));

  const targetBgColor = useMemo(() => new THREE.Color(), []);
  const currentBgColor = useMemo(() => {
    const pal = PALETTES[params.palette];
    return new THREE.Color(darkMode ? pal.bgDark : pal.bgLight);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Responsive camera framing so the full billowing plume fits beautifully on desktop & portrait mobile
  const baseCameraZ = useMemo(() => {
    const aspect = size.width / Math.max(1, size.height);
    if (aspect < 0.75) return 8.6;
    if (aspect < 1.1) return 7.4;
    return 6.35;
  }, [size.width, size.height]);

  useEffect(() => {
    scene.background = currentBgColor;
  }, [scene, currentBgColor]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05);
    const pal = PALETTES[params.palette];
    targetBgColor.set(darkMode ? pal.bgDark : pal.bgLight);
    currentBgColor.lerp(targetBgColor, 1 - Math.exp(-8 * dt));
    scene.background = currentBgColor;

    // Gentle studio parallax camera drift following cursor
    const targetX = pointerActiveRef.current ? pointerNdcRef.current.x * 0.42 : 0;
    const targetY = 0.08 + (pointerActiveRef.current ? pointerNdcRef.current.y * 0.28 : 0);
    const camLerp = 1 - Math.exp(-3.2 * dt);
    camera.position.x = THREE.MathUtils.lerp(camera.position.x, targetX, camLerp);
    camera.position.y = THREE.MathUtils.lerp(camera.position.y, targetY, camLerp);
    camera.position.z = THREE.MathUtils.lerp(camera.position.z, baseCameraZ, camLerp);
    camera.lookAt(0.05, 0.02, 0);
  });

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    pointerWorldRef.current.copy(e.point);
    pointerActiveRef.current = true;
    pointerNdcRef.current.set(e.pointer.x, e.pointer.y);
    onPointerInteract();
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerWorldRef.current.copy(e.point);
    pointerActiveRef.current = true;
    onPointerInteract();
    onTriggerBurst(
      [e.point.x, e.point.y, e.point.z + 0.15],
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
    );
  };

  const handlePointerOut = () => {
    pointerActiveRef.current = false;
  };

  return (
    <>
      <FlowerPlume
        params={params}
        darkMode={darkMode}
        resetSignal={resetSignal}
        burstEvent={burstEvent}
        pointerWorldRef={pointerWorldRef}
        pointerActiveRef={pointerActiveRef}
        onParticleCountReady={onParticleCountReady}
      />

      {/* Full-viewport invisible raycast plane at z = 0 for buttery 3D cursor advection */}
      <mesh
        position={[0, 0, 0]}
        onPointerMove={handlePointerMove}
        onPointerDown={handlePointerDown}
        onPointerOut={handlePointerOut}
      >
        <planeGeometry args={[28, 20]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}
