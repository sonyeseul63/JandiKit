import { DEFAULT_MAPPING, GROWTH_POLICY, type ContributionLevel, type ContributionMapping } from './contributionPolicy';
import { FOREST_PALETTE_PRESETS, type ForestPalette } from './forestPalette';
import { FOREST_DIMENSION_PRESETS, type ForestDimensions } from './forestDimensions';

/**
 * Data contract (docs/05-data-contract.md).
 * Pure types: no Three.js or Vue imports allowed in src/core.
 */

export type RenderMode = 'points' | 'wireframe' | 'ocean' | 'carpet' | 'image' | 'forest' | 'original';
export const RENDER_MODES: readonly RenderMode[] = ['points', 'wireframe', 'ocean', 'carpet', 'image', 'forest', 'original'];

export interface ContributionDay {
  /** YYYY-MM-DD, treated as a calendar date (no time-zone conversion). */
  date: string;
  /** Integer >= 0. */
  count: number;
  /** Sunday=0 ... Saturday=6 */
  weekday: number;
  color?: string;
  level?: ContributionLevel;
}

export interface ContributionCalendar {
  schemaVersion: 1;
  source: 'mock' | 'github';
  username?: string;
  from: string;
  to: string;
  /** When the data was collected (ISO 8601). Set by the data-collection script. */
  generatedAt?: string;
  /** Each week has exactly 7 slots, indexed by weekday. Missing days are null. */
  weeks: Array<Array<ContributionDay | null>>;
}

/** How the user's image is fitted to the surface (docs/04). */
export type ImageFit = 'stretch' | 'contain' | 'cover';
export const IMAGE_FITS: readonly ImageFit[] = ['stretch', 'contain', 'cover'];

export const GROUND_PLANT_KINDS = ['grass', 'flower', 'shrub'] as const;
export type GroundPlantKind = typeof GROUND_PLANT_KINDS[number];
export type GroundPlantAppearance = Readonly<Record<GroundPlantKind, Readonly<{ tint: string; roughness: number }>>>;
const DEFAULT_GROUND_PLANT = Object.freeze({ tint: '#ffffff', roughness: 0.88 });
export const DEFAULT_GROUND_PLANT_APPEARANCE: GroundPlantAppearance = Object.freeze({
  grass: DEFAULT_GROUND_PLANT, flower: DEFAULT_GROUND_PLANT, shrub: DEFAULT_GROUND_PLANT,
});

export interface RenderOptions {
  mode: RenderMode;
  forest: Readonly<ForestDimensions>;
  forestPalette: ForestPalette;
  mapping: ContributionMapping;
  growthHalf: number;
  seed: number;
  forestFloor: boolean;
  soilColor: string;
  treeLeafTint: string;
  treeBarkTint: string;
  treeRoughness: number;
  plantFinish: number | null;
  groundPlantAppearance: GroundPlantAppearance;
  lightScale: number;
  expression: 'data' | 'art';
  styleStrength: number;
  /** Default 3, allowed range 0..10. */
  heightScale: number;
  /** 0..1. 0 = original grid; > 0 = display-only smoothing + 4× interpolation of the surface. */
  smoothing: number;
  /** Image mode only. Default 'stretch'. */
  imageFit: ImageFit;
  color: string;
  background: string | 'transparent';
}

export const DAYS_PER_WEEK = 7;
export const HEIGHT_SCALE_MIN = 0;
export const HEIGHT_SCALE_MAX = 10;

export const DEFAULT_RENDER_OPTIONS: Readonly<RenderOptions> = Object.freeze({
  mode: 'ocean',
  forest: FOREST_DIMENSION_PRESETS.existing,
  forestPalette: FOREST_PALETTE_PRESETS.original,
  mapping: DEFAULT_MAPPING,
  growthHalf: GROWTH_POLICY.halfGrowthAfter20,
  seed: 20261202,
  forestFloor: true,
  soilColor: '#c88750',
  treeLeafTint: '#ffffff',
  treeBarkTint: '#ffffff',
  treeRoughness: 0.88,
  plantFinish: 0.88,
  groundPlantAppearance: DEFAULT_GROUND_PLANT_APPEARANCE,
  lightScale: 1,
  expression: 'data',
  styleStrength: 0.65,
  heightScale: 3,
  smoothing: 0,
  imageFit: 'stretch',
  color: '#3fb950',
  background: '#0d1117',
});
