export interface ContainerDimensions {
  width: number;
  height: number;
  depth: number;
}

export interface ProjectedCavityBounds {
  width: number;
  height: number;
  centerYOffset: number;
}

export interface BurstEvent {
  id: number;
  position: [number, number, number];
  strength: number;
}
