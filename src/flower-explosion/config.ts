import type { ContainerDimensions } from './types';

/** 16:9 landscape invisible-box proportions — generous gallery presence without full-screen */
export const DEFAULT_CONTAINER: ContainerDimensions = {
  width: 9.6,
  height: 5.4,
  depth: 2.2,
};

/** Warm gallery off-white backdrop matching squishy-grok */
export const STUDIO_BACKGROUND = '#f6f5f2';

/** High-density sakura cloud lifecycle & tuning */
export const PETAL_CONFIG = {
  /** Maximum instanced petal capacity in GPU buffer */
  maxPool: 2000,
  /** Ambient cloud petals that always drift in billowing clusters inside the box */
  ambientCount: 460,
  /** Soft cap above which oldest excess petals smoothly scale down */
  softCap: 1150,
  /** Number of new petals burst on click/tap explosion */
  clickBurstCount: 185,
  /** Minimum world distance cursor travels before emitting a hover cloud burst */
  hoverEmitDistance: 0.16,
  /** Number of petals emitted per hover step */
  hoverEmitCount: 22,
};

/**
 * Curated sakura petal color variations inspired by soft translucent
 * cherry-blossom clouds: [baseColor, tipColor]
 */
export const SAKURA_SHADES: Array<{
  base: [number, number, number];
  tip: [number, number, number];
}> = [
  // Classic soft sakura blush -> creamy porcelain edge
  { base: [0.91, 0.44, 0.57], tip: [1.0, 0.91, 0.94] },
  // Delicate pale porcelain pink
  { base: [0.95, 0.60, 0.71], tip: [1.0, 0.96, 0.97] },
  // Warm rose-coral heart -> soft peach-blush tip
  { base: [0.87, 0.34, 0.48], tip: [0.99, 0.80, 0.85] },
  // Richer cherry-blossom rose petal (adds soft cloud core depth)
  { base: [0.80, 0.25, 0.42], tip: [0.96, 0.66, 0.76] },
];
