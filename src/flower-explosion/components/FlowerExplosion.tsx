import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import * as THREE from 'three';
import clsx from 'clsx';
import { DEFAULT_PARAMS, PALETTES } from '../config';
import type { BurstEvent, SimulationParams } from '../types';
import { FloatingDock } from './FloatingDock';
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

  const [params, setParams] = useState<SimulationParams>(DEFAULT_PARAMS);
  const [darkMode, setDarkMode] = useState(false);
  const [tuneOpen, setTuneOpen] = useState(false);
  const [burstCount, setBurstCount] = useState(1);
  const [particleCount, setParticleCount] = useState(16384);
  const [resetSignal, setResetSignal] = useState(0);
  const [burstEvent, setBurstEvent] = useState<BurstEvent | null>(null);
  const [hasInteracted, setHasInteracted] = useState(false);
  const [ripples, setRipples] = useState<TapRipple[]>([]);

  const activePalette = PALETTES[params.palette];
  const bgColor = darkMode ? activePalette.bgDark : activePalette.bgLight;

  // Sync page chrome / mobile theme-color smoothly
  useEffect(() => {
    document.body.style.backgroundColor = bgColor;
    document.documentElement.style.backgroundColor = bgColor;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', bgColor);
  }, [bgColor]);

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
      setBurstCount((c) => c + 1);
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

  const handleDockBurst = useCallback(() => {
    const jitterX = (Math.random() - 0.5) * 1.4;
    const jitterY = (Math.random() - 0.5) * 0.9;
    handleTriggerBurst([jitterX, jitterY, 0.25]);
  }, [handleTriggerBurst]);

  const handleReset = useCallback(() => {
    setResetSignal((s) => s + 1);
    setBurstCount(1);
  }, []);

  const handleChangeParams = useCallback((next: Partial<SimulationParams>) => {
    setParams((prev) => ({ ...prev, ...next }));
  }, []);

  const handleToggleTune = useCallback(() => {
    setTuneOpen((open) => !open);
  }, []);

  const handleCloseTune = useCallback(() => {
    setTuneOpen(false);
  }, []);

  const handleToggleDarkMode = useCallback(() => {
    setDarkMode((prev) => !prev);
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
      data-theme={darkMode ? 'dark' : 'light'}
      className="fe-root"
      style={{ backgroundColor: bgColor }}
    >
      <div className="fe-canvas-wrap">
        <Canvas
          dpr={canvasDpr}
          camera={{ position: [0, 0.08, 6.35], fov: 38, near: 0.1, far: 45 }}
          gl={{
            antialias: true,
            stencil: false,
            powerPreference: 'high-performance',
            toneMapping: THREE.ACESFilmicToneMapping,
            toneMappingExposure: 1.06,
          }}
        >
          <Suspense fallback={null}>
            <FlowerScene
              params={params}
              darkMode={darkMode}
              resetSignal={resetSignal}
              burstEvent={burstEvent}
              onTriggerBurst={handleTriggerBurst}
              onPointerInteract={handlePointerInteract}
              onParticleCountReady={setParticleCount}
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

      {/* Subtle studio interaction cue that fades once the user engages */}
      <div
        className={clsx('fe-cue', !hasInteracted && 'is-visible')}
        aria-hidden={hasInteracted}
      >
        <p className="fe-cue-text">
          <span className="fe-cue-hover">Move cursor to advect · Click to bloom</span>
          <span className="fe-cue-touch">Drag to advect · Tap to bloom</span>
        </p>
      </div>

      <FloatingDock
        burstCount={burstCount}
        particleCount={particleCount}
        params={params}
        tuneOpen={tuneOpen}
        darkMode={darkMode}
        onChangeParams={handleChangeParams}
        onToggleTune={handleToggleTune}
        onCloseTune={handleCloseTune}
        onBurst={handleDockBurst}
        onReset={handleReset}
        onToggleDarkMode={handleToggleDarkMode}
      />
    </div>
  );
}
