import type { ContainerDimensions } from './types';

/** Exact portrait invisible-box proportions matching squishy-grok */
export const DEFAULT_CONTAINER: ContainerDimensions = {
  width: 5.4,
  height: 6.4,
  depth: 1.85,
};

/** Warm gallery off-white backdrop matching squishy-grok */
export const STUDIO_BACKGROUND = '#f6f5f2';

/** Petal lifecycle & density tuning */
export const PETAL_CONFIG = {
  /** Maximum instanced petal capacity in GPU buffer */
  maxPool: 260,
  /** Ambient cluster that always floats softly inside the box */
  ambientCount: 44,
  /** Soft cap above which excess petals gently accelerate their scale-down drain */
  softCap: 115,
  /** Number of new petals burst on click/tap explosion */
  clickBurstCount: 34,
  /** Minimum world distance cursor travels before emitting a hover burst */
  hoverEmitDistance: 0.24,
  /** Number of petals emitted per hover burst step */
  hoverEmitCount: 4,
};

/**
 * Curated sakura petal color variations (linear-ish RGB) inspired by the
 * soft translucent blush-to-rose cherry blossom reference:
 * [baseColor, tipColor]
 */
export const SAKURA_SHADES: Array<{
  base: [number, number, number];
  tip: [number, number, number];
}> = [
  // Classic soft sakura blush -> creamy white edge
  { base: [0.91, 0.45, 0.58], tip: [1.0, 0.91, 0.94] },
  // Delicate pale porcelain pink
  { base: [0.95, 0.62, 0.72], tip: [1.0, 0.96, 0.97] },
  // Warm rose-coral heart -> soft peach-blush tip
  { base: [0.87, 0.34, 0.48], tip: [0.99, 0.80, 0.85] },
  // Richer cherry-blossom rose petal
  { base: [0.82, 0.27, 0.44], tip: [0.97, 0.68, 0.77] },
];
