export type PaletteId = 'crimson' | 'sakura' | 'marigold' | 'obsidian';

export interface FloralPalette {
  id: PaletteId;
  label: string;
  swatch: string;
  /** Deepest crevice / core shadow color */
  core: [number, number, number];
  /** Rich midtone velvety petal color */
  mid: [number, number, number];
  /** Sunlit outer petal color */
  bright: [number, number, number];
  /** Feathery backlit subsurface rim highlight */
  rim: [number, number, number];
  /** Warm studio backdrop (light mode) */
  bgLight: string;
  /** Deep studio backdrop (dark mode) */
  bgDark: string;
}

export interface SimulationParams {
  turbulence: number;
  cursorForce: number;
  petalScale: number;
  returnSpeed: number;
  palette: PaletteId;
}

export interface PyroLobe {
  /** Center position in world space */
  center: [number, number, number];
  /** Base spherical radius */
  radius: number;
  /** Relative share of particles allocated to this lobe */
  weight: number;
}

export interface BurstEvent {
  id: number;
  position: [number, number, number];
  strength: number;
}
