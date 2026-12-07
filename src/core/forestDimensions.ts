export interface ForestDimensions {
  cellSpacing: number;
  plantScale: number;
  canopyScale: number;
  grassDensity: number;
  influenceRadius: number;
}

export const FOREST_DIMENSION_CONTROLS = [
  { key: 'cellSpacing', label: 'Cell Spacing', min: 0.5, max: 1.2 },
  { key: 'plantScale', label: 'Plant Scale', min: 0.75, max: 1.8 },
  { key: 'canopyScale', label: 'Canopy Scale', min: 0.75, max: 1.55 },
  { key: 'grassDensity', label: 'Grass Density', min: 0.5, max: 2 },
  { key: 'influenceRadius', label: 'Influence Radius', min: 0.65, max: 1.6 },
] as const satisfies readonly { key: keyof ForestDimensions; label: string; min: number; max: number }[];

export const FOREST_DIMENSION_PRESETS = {
  existing: Object.freeze({ cellSpacing: 1, plantScale: 1, canopyScale: 1, grassDensity: 1, influenceRadius: 1 }),
  compact: Object.freeze({ cellSpacing: 0.7, plantScale: 1.3, canopyScale: 1.1, grassDensity: 1.35, influenceRadius: 1.15 }),
  dense: Object.freeze({ cellSpacing: 0.55, plantScale: 1.65, canopyScale: 1.25, grassDensity: 1.75, influenceRadius: 1.35 }),
} satisfies Record<string, Readonly<ForestDimensions>>;

export function isForestDimensionValue(key: keyof ForestDimensions, value: unknown): value is number {
  const { min, max } = FOREST_DIMENSION_CONTROLS.find((control) => control.key === key)!;
  return typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max;
}

export function sameForestDimensions(a: Readonly<ForestDimensions>, b: Readonly<ForestDimensions>): boolean {
  return FOREST_DIMENSION_CONTROLS.every(({ key }) => a[key] === b[key]);
}
