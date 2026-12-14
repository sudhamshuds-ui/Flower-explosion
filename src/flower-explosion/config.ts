import type { FloralPalette, PaletteId, PyroLobe, SimulationParams } from './types';

export const PALETTES: Record<PaletteId, FloralPalette> = {
  crimson: {
    id: 'crimson',
    label: 'Crimson',
    swatch: '#c92a2f',
    core: [0.065, 0.005, 0.008],
    mid: [0.56, 0.055, 0.065],
    bright: [0.85, 0.19, 0.19],
    rim: [0.99, 0.54, 0.50],
    bgLight: '#d4d2ce',
    bgDark: '#0e0b0c',
  },
  sakura: {
    id: 'sakura',
    label: 'Sakura',
    swatch: '#e88da3',
    core: [0.16, 0.03, 0.06],
    mid: [0.74, 0.28, 0.39],
    bright: [0.95, 0.58, 0.67],
    rim: [1.0, 0.86, 0.90],
    bgLight: '#dad7d5',
    bgDark: '#0f0c0e',
  },
  marigold: {
    id: 'marigold',
    label: 'Marigold',
    swatch: '#e0641a',
    core: [0.10, 0.015, 0.004],
    mid: [0.68, 0.16, 0.025],
    bright: [0.96, 0.42, 0.08],
    rim: [1.0, 0.78, 0.34],
    bgLight: '#d6d3cd',
    bgDark: '#0f0c09',
  },
  obsidian: {
    id: 'obsidian',
    label: 'Obsidian',
    swatch: '#4a4752',
    core: [0.018, 0.018, 0.024],
    mid: [0.13, 0.125, 0.155],
    bright: [0.34, 0.33, 0.39],
    rim: [0.78, 0.76, 0.84],
    bgLight: '#d7d6d4',
    bgDark: '#09090c',
  },
};

export const PALETTE_LIST: FloralPalette[] = [
  PALETTES.crimson,
  PALETTES.sakura,
  PALETTES.marigold,
  PALETTES.obsidian,
];

export const DEFAULT_PARAMS: SimulationParams = {
  turbulence: 0.62,
  cursorForce: 0.72,
  petalScale: 1.0,
  returnSpeed: 0.45,
  palette: 'crimson',
};

/**
 * Eight overlapping billowing pyroclastic lobes sculpted to echo the
 * asymmetric cauliflower-like plume silhouette in the reference image:
 * - Heavy shadowed base
 * - Tall upper-right billowing crown
 * - Full mid-right + lower-right puffs
 * - Mid-left rising bulge + far-left trailing wisp
 */
export const HERO_PYRO_LOBES: PyroLobe[] = [
  // Central massive core puff
  { center: [0.22, -0.35, 0.05], radius: 1.48, weight: 0.19 },
  // Tall upper-right billowing crown
  { center: [1.05, 1.38, -0.35], radius: 1.18, weight: 0.15 },
  // High right-center sunlit shoulder
  { center: [0.95, 0.42, 0.38], radius: 1.24, weight: 0.16 },
  // Lower-right trailing billow
  { center: [1.72, -0.68, 0.22], radius: 1.16, weight: 0.13 },
  // Mid-left rising secondary puff
  { center: [-1.02, 0.36, 0.18], radius: 1.12, weight: 0.14 },
  // Far-left outer curling plume
  { center: [-2.12, -0.58, -0.08], radius: 1.05, weight: 0.11 },
  // Lower-left dark undercut lobe
  { center: [-0.95, -1.05, 0.32], radius: 1.04, weight: 0.07 },
  // Upper-right back crown depth lobe
  { center: [1.85, 1.05, -0.68], radius: 0.92, weight: 0.05 },
];
