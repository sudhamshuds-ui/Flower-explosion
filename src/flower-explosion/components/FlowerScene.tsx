import { useEffect, useRef } from 'react';
import { useThree, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { STUDIO_BACKGROUND } from '../config';
import type { BurstEvent, ContainerDimensions, ProjectedCavityBounds } from '../types';
import { SakuraSwarm } from './SakuraSwarm';

interface FlowerSceneProps {
  container: ContainerDimensions;
  burstEvent: BurstEvent | null;
  onTriggerBurst: (worldPos: [number, number, number], clientX?: number, clientY?: number) => void;
  onPointerInteract: () => void;
  onBoundsProject?: (bounds: ProjectedCavityBounds) => void;
}

const _projTL = new THREE.Vector3();
const _projBR = new THREE.Vector3();

/**
 * Keeps the portrait invisible container (5.4 × 6.4) framed identically to
 * squishy-grok with generous warm gallery margins across desktop & mobile,
 * and projects its exact 3D bounding-box footprint into viewport pixels.
 */
function ResponsiveCameraRig({
  container,
  onBoundsProject,
}: {
  container: ContainerDimensions;
  onBoundsProject?: (bounds: ProjectedCavityBounds) => void;
}) {
  const { camera, size } = useThree();

  useEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera)) return;
    const aspect = Math.max(0.45, size.width / Math.max(1, size.height));
    const vFovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfTanV = Math.tan(vFovRad * 0.5);
    const halfTanH = halfTanV * aspect;

    // Larger 16:9 gallery box (~78% viewport) with clean warm studio margins
    const targetH = container.height * 1.24;
    const targetW = container.width * 1.22;

    const distV = (targetH * 0.5) / halfTanV;
    const distH = (targetW * 0.5) / halfTanH;
    const zDist = Math.max(distV, distH, 10.6);

    camera.position.set(0, 0, zDist);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    if (onBoundsProject && size.width > 0 && size.height > 0) {
      const halfW = container.width * 0.5;
      const halfH = container.height * 0.5;
      const projZ = container.depth * 0.25;
      _projTL.set(-halfW, halfH, projZ).project(camera);
      _projBR.set(halfW, -halfH, projZ).project(camera);
      const leftPx = (_projTL.x * 0.5 + 0.5) * size.width;
      const rightPx = (_projBR.x * 0.5 + 0.5) * size.width;
      const topPx = (0.5 - _projTL.y * 0.5) * size.height;
      const bottomPx = (0.5 - _projBR.y * 0.5) * size.height;
      onBoundsProject({
        width: Math.max(0, rightPx - leftPx),
        height: Math.max(0, bottomPx - topPx),
        centerYOffset: (topPx + bottomPx) * 0.5 - size.height * 0.5,
      });
    }
  }, [camera, container.depth, container.height, container.width, onBoundsProject, size.height, size.width]);

  return null;
}

export function FlowerScene({
  container,
  burstEvent,
  onTriggerBurst,
  onPointerInteract,
  onBoundsProject,
}: FlowerSceneProps) {
  const pointerWorldRef = useRef(new THREE.Vector3(0, 0, 0));
  const pointerActiveRef = useRef(false);

  const handlePointerEnter = (e: ThreeEvent<PointerEvent>) => {
    pointerWorldRef.current.copy(e.point);
    pointerActiveRef.current = true;
    onPointerInteract();
  };

  const handlePointerMove = (e: ThreeEvent<PointerEvent>) => {
    pointerWorldRef.current.copy(e.point);
    pointerActiveRef.current = true;
    onPointerInteract();
  };

  const handlePointerLeave = () => {
    pointerActiveRef.current = false;
  };

  const handlePointerDown = (e: ThreeEvent<PointerEvent>) => {
    pointerWorldRef.current.copy(e.point);
    pointerActiveRef.current = true;
    onPointerInteract();
    onTriggerBurst(
      [e.point.x, e.point.y, e.point.z],
      e.nativeEvent.clientX,
      e.nativeEvent.clientY,
    );
  };

  return (
    <>
      <color attach="background" args={[STUDIO_BACKGROUND]} />
      <ResponsiveCameraRig container={container} onBoundsProject={onBoundsProject} />

      <SakuraSwarm
        container={container}
        pointerWorldRef={pointerWorldRef}
        pointerActiveRef={pointerActiveRef}
        burstEvent={burstEvent}
      />

      {/* Invisible portrait box hover & click plane matching squishy-grok */}
      <mesh
        position={[0, 0, container.depth * 0.25]}
        onPointerEnter={handlePointerEnter}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
      >
        <planeGeometry args={[container.width, container.height]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>
    </>
  );
}
