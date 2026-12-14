import { memo, useEffect, useRef } from 'react';
import NumberFlow from '@number-flow/react';
import clsx from 'clsx';
import { DEFAULT_PARAMS, PALETTE_LIST } from '../config';
import type { PaletteId, SimulationParams } from '../types';

interface FloatingDockProps {
  burstCount: number;
  particleCount: number;
  params: SimulationParams;
  tuneOpen: boolean;
  darkMode: boolean;
  onChangeParams: (next: Partial<SimulationParams>) => void;
  onToggleTune: () => void;
  onCloseTune: () => void;
  onBurst: () => void;
  onReset: () => void;
  onToggleDarkMode: () => void;
}

export const FloatingDock = memo(function FloatingDock({
  burstCount,
  particleCount,
  params,
  tuneOpen,
  darkMode,
  onChangeParams,
  onToggleTune,
  onCloseTune,
  onBurst,
  onReset,
  onToggleDarkMode,
}: FloatingDockProps) {
  const anchorRef = useRef<HTMLDivElement>(null);

  // Close Tune popover on Escape (no animation delay for keyboard action) or outside click
  useEffect(() => {
    if (!tuneOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseTune();
      }
    };

    const handlePointerDown = (e: PointerEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        onCloseTune();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('pointerdown', handlePointerDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [tuneOpen, onCloseTune]);

  const isModified =
    Math.abs(params.turbulence - DEFAULT_PARAMS.turbulence) > 0.01 ||
    Math.abs(params.cursorForce - DEFAULT_PARAMS.cursorForce) > 0.01 ||
    Math.abs(params.petalScale - DEFAULT_PARAMS.petalScale) > 0.01 ||
    Math.abs(params.returnSpeed - DEFAULT_PARAMS.returnSpeed) > 0.01 ||
    params.palette !== DEFAULT_PARAMS.palette;

  const energyFill = Math.min(1, 0.25 + (burstCount % 8) * 0.1);

  return (
    <div ref={anchorRef} className="fe-dock-anchor">
      {/* Origin-aware minimal parameter popover (scales from bottom center, never from 0) */}
      <div
        id="fe-tune-popover"
        className={clsx('fe-popover', tuneOpen && 'is-open')}
        role="dialog"
        aria-label="Simulation parameters"
        aria-hidden={!tuneOpen}
      >
        <div className="fe-popover-header">
          <span className="fe-popover-title">Parameters</span>
          <span className="fe-popover-meta">
            {new Intl.NumberFormat().format(particleCount)} florets
          </span>
        </div>

        {/* Palette swatches */}
        <div className="fe-palette-row" role="radiogroup" aria-label="Color palette">
          {PALETTE_LIST.map((pal) => {
            const active = params.palette === pal.id;
            return (
              <button
                key={pal.id}
                type="button"
                role="radio"
                aria-checked={active}
                tabIndex={tuneOpen ? 0 : -1}
                className={clsx('fe-palette-chip', active && 'is-active')}
                onClick={() => onChangeParams({ palette: pal.id as PaletteId })}
              >
                <span
                  className="fe-palette-dot"
                  style={{ backgroundColor: pal.swatch }}
                  aria-hidden="true"
                />
                <span>{pal.label}</span>
              </button>
            );
          })}
        </div>

        <div className="fe-slider-list">
          <label className="fe-slider-row">
            <span className="fe-slider-head">
              <span className="fe-slider-label">Turbulence</span>
              <span className="fe-slider-val">{Math.round(params.turbulence * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.1}
              max={1.4}
              step={0.02}
              value={params.turbulence}
              tabIndex={tuneOpen ? 0 : -1}
              onChange={(e) => onChangeParams({ turbulence: parseFloat(e.target.value) })}
              className="fe-slider"
            />
          </label>

          <label className="fe-slider-row">
            <span className="fe-slider-head">
              <span className="fe-slider-label">Cursor Force</span>
              <span className="fe-slider-val">{Math.round(params.cursorForce * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.15}
              max={1.5}
              step={0.02}
              value={params.cursorForce}
              tabIndex={tuneOpen ? 0 : -1}
              onChange={(e) => onChangeParams({ cursorForce: parseFloat(e.target.value) })}
              className="fe-slider"
            />
          </label>

          <label className="fe-slider-row">
            <span className="fe-slider-head">
              <span className="fe-slider-label">Petal Size</span>
              <span className="fe-slider-val">{params.petalScale.toFixed(2)}×</span>
            </span>
            <input
              type="range"
              min={0.65}
              max={1.45}
              step={0.02}
              value={params.petalScale}
              tabIndex={tuneOpen ? 0 : -1}
              onChange={(e) => onChangeParams({ petalScale: parseFloat(e.target.value) })}
              className="fe-slider"
            />
          </label>

          <label className="fe-slider-row">
            <span className="fe-slider-head">
              <span className="fe-slider-label">Cohesion</span>
              <span className="fe-slider-val">{Math.round(params.returnSpeed * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.12}
              max={1.0}
              step={0.02}
              value={params.returnSpeed}
              tabIndex={tuneOpen ? 0 : -1}
              onChange={(e) => onChangeParams({ returnSpeed: parseFloat(e.target.value) })}
              className="fe-slider"
            />
          </label>
        </div>

        {isModified && (
          <button
            type="button"
            className="fe-popover-reset"
            tabIndex={tuneOpen ? 0 : -1}
            onClick={() => onChangeParams({ ...DEFAULT_PARAMS })}
          >
            Reset defaults
          </button>
        )}
      </div>

      {/* Main Translucent Floating Pill Dock */}
      <nav
        id="fe-floating-dock"
        className="fe-dock"
        aria-label="Flower explosion controls"
      >
        <div className="fe-counter" aria-live="polite">
          <span className="fe-counter-badge">PYRO</span>
          <span className="fe-counter-nums">
            <NumberFlow value={burstCount} format={{ minimumIntegerDigits: 2 }} willChange />
          </span>
          <span className="fe-counter-bar" aria-hidden="true">
            <span
              className="fe-counter-bar-fill"
              style={{ transform: `scaleX(${energyFill})` }}
            />
          </span>
        </div>

        <span className="fe-dock-divider" aria-hidden="true" />

        <div className="fe-dock-actions">
          <button
            id="btn-burst"
            type="button"
            className="fe-dock-btn"
            onClick={onBurst}
          >
            Bloom
          </button>

          <button
            id="btn-tune"
            type="button"
            className={clsx('fe-dock-btn', tuneOpen && 'is-active')}
            aria-expanded={tuneOpen}
            aria-controls="fe-tune-popover"
            onClick={onToggleTune}
          >
            Tune
          </button>

          <button
            id="btn-reset"
            type="button"
            className="fe-dock-btn fe-dock-btn-subtle"
            onClick={onReset}
          >
            Reset
          </button>
        </div>

        <span className="fe-dock-divider" aria-hidden="true" />

        {/* Dark / Light Mode Toggle with rotational blur-masked icon morph */}
        <button
          id="btn-toggle-theme"
          type="button"
          className="fe-dock-btn fe-dock-btn-icon"
          onClick={onToggleDarkMode}
          aria-label={darkMode ? 'Switch to light studio' : 'Switch to dark studio'}
          aria-pressed={darkMode}
        >
          <span className="fe-morph-stack" aria-hidden="true">
            <span
              className={clsx(
                'fe-morph-item',
                'fe-morph-icon',
                !darkMode && 'is-current',
              )}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path
                  d="M12.9 10.2A5.5 5.5 0 0 1 5.8 3.1a5.5 5.5 0 1 0 7.1 7.1Z"
                  stroke="currentColor"
                  strokeWidth="1.45"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </span>
            <span
              className={clsx(
                'fe-morph-item',
                'fe-morph-icon',
                darkMode && 'is-current',
              )}
            >
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="2.8" stroke="currentColor" strokeWidth="1.45" />
                <path
                  d="M8 1.8V3M8 13V14.2M1.8 8H3M13 8H14.2M3.6 3.6L4.5 4.5M11.5 11.5L12.4 12.4M12.4 3.6L11.5 4.5M4.5 11.5L3.6 12.4"
                  stroke="currentColor"
                  strokeWidth="1.4"
                  strokeLinecap="round"
                />
              </svg>
            </span>
          </span>
        </button>
      </nav>
    </div>
  );
});
