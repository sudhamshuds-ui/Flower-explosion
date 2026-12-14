import { Suspense, useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import clsx from 'clsx';
import { DEFAULT_CONTAINER, STUDIO_BACKGROUND } from '../config';
import type { BurstEvent, ProjectedCavityBounds } from '../types';
import { FlowerScene } from './FlowerScene';
import '../styles/flower-explosion.css';

interface TapRipple {
  id: number;
  x: number;
  y: number;
}

export function FlowerExplosion() {
  const rootRef = useRef<HTMLDivElement>(null);
  const nextBurstIdRef = useRef(1);
  const nextRippleIdRef = useRef(1);
  const frameMaskId = useId();

  const [burstEvent, setBurstEvent] = useState<BurstEvent | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [ripples, setRipples] = useState<TapRipple[]>([]);
  const [frameSize, setFrameSize] = useState({ w: 468, h: 556 });

  useEffect(() => {
    document.body.style.backgroundColor = STUDIO_BACKGROUND;
    document.documentElement.style.backgroundColor = STUDIO_BACKGROUND;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', STUDIO_BACKGROUND);
  }, []);

  const spawnRipple = useCallback((clientX: number, clientY: number) => {
    const rect = rootRef.current?.getBoundingClientRect();
    if (!rect) return;
    const id = nextRippleIdRef.current++;
    setRipples((prev) => [
      ...prev.slice(-3),
      { id, x: clientX - rect.left, y: clientY - rect.top },
    ]);
  }, []);

  const handleRippleEnd = useCallback((id: number) => {
    setRipples((prev) => prev.filter((r) => r.id !== id));
  }, []);

  const handlePointerInteract = useCallback(() => {
    setHasInteracted((prev) => (prev ? prev : true));
  }, []);

  const handleTriggerBurst = useCallback(
    (worldPos: [number, number, number], clientX?: number, clientY?: number) => {
      setHasInteracted(true);
      setBurstEvent({
        id: nextBurstIdRef.current++,
        position: worldPos,
        strength: 1.15,
      });
      if (typeof clientX === 'number' && typeof clientY === 'number') {
        spawnRipple(clientX, clientY);
      }
    },
    [spawnRipple],
  );

  // Project exact 3D invisible bounding-box dimensions into CSS vars & SVG viewBox
  const handleBoundsProject = useCallback((bounds: ProjectedCavityBounds) => {
    const el = rootRef.current;
    if (el) {
      el.style.setProperty('--fe-cavity-w', `${bounds.width.toFixed(1)}px`);
      el.style.setProperty('--fe-cavity-h', `${bounds.height.toFixed(1)}px`);
      el.style.setProperty('--fe-cavity-cy', `${bounds.centerYOffset.toFixed(1)}px`);
    }
    const w = Math.max(40, Math.round(bounds.width));
    const h = Math.max(40, Math.round(bounds.height));
    setFrameSize((prev) => (prev.w === w && prev.h === h ? prev : { w, h }));
  }, []);

  const canvasDpr = useMemo<[number, number]>(
    () =>
      typeof window !== 'undefined' && window.matchMedia('(pointer: coarse)').matches
        ? [1, 1.35]
        : [1, 1.75],
    [],
  );

  return (
    <div
      ref={rootRef}
      className="fe-root"
      style={{ backgroundColor: STUDIO_BACKGROUND }}
    >
      <div className="fe-canvas-wrap">
        <Canvas
          dpr={canvasDpr}
          camera={{ position: [0, 0, 12.2], fov: 34, near: 0.1, far: 50 }}
          gl={{
            antialias: true,
            stencil: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.04,
          }}
        >
          <Suspense fallback={null}>
            <FlowerScene
              container={DEFAULT_CONTAINER}
              burstEvent={burstEvent}
              onTriggerBurst={handleTriggerBurst}
              onPointerInteract={handlePointerInteract}
              onBoundsProject={handleBoundsProject}
            />
          </Suspense>
        </Canvas>
      </div>

      {/* Same-frame expanding hairline ripple on click/tap */}
      <div className="fe-ripple-layer" aria-hidden="true">
        {ripples.map((r) => (
          <span
            key={r.id}
            className="fe-tap-ripple"
            style={{ left: `${r.x}px`, top: `${r.y}px` }}
            onAnimationEnd={() => handleRippleEnd(r.id)}
          />
        ))}
      </div>

      {/* Subtle starter gallery frame matching the exact projected invisible 3D box (fades on hover) */}
      <div
        className={clsx('fe-empty-cue', !hasInteracted && 'is-visible')}
        aria-hidden={hasInteracted}
      >
        <div className="fe-empty-frame">
          <svg
            className="fe-empty-frame-svg"
            viewBox={`0 0 ${frameSize.w} ${frameSize.h}`}
            width="100%"
            height="100%"
            aria-hidden="true"
          >
            <defs>
              <mask id={frameMaskId}>
                <rect
                  x={1}
                  y={1}
                  width={Math.max(2, frameSize.w - 2)}
                  height={Math.max(2, frameSize.h - 2)}
                  rx={32}
                  ry={32}
                  fill="none"
                  stroke="white"
                  strokeWidth={4}
                  pathLength={1}
                  className="fe-frame-draw-mask"
                />
              </mask>
            </defs>
            <rect
              x={1}
              y={1}
              width={Math.max(2, frameSize.w - 2)}
              height={Math.max(2, frameSize.h - 2)}
              rx={32}
              ry={32}
              fill="none"
              stroke="currentColor"
              strokeWidth={1.5}
              strokeDasharray="5 5"
              strokeLinecap="round"
              mask={`url(#${frameMaskId})`}
            />
          </svg>
          <p className="fe-empty-text">
            <span className="fe-cue-hover">Hover to bloom · Click to burst</span>
            <span className="fe-cue-touch">Drag to bloom · Tap to burst</span>
          </p>
        </div>
      </div>
    </div>
  );
}
