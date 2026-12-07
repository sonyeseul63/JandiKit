import { DAYS_PER_WEEK } from './types';

/**
 * Layout = spacing of the grid, independent of the data (docs/product spec §4).
 *   x = (weekIndex - (weeks - 1) / 2) * weekSpacing
 *   z = (weekday  - 3)               * daySpacing
 * Changing it never removes, merges or reorders days, and never changes
 * heights, UVs or the missing-day policy. It is not camera zoom and not the
 * PNG aspect ratio.
 */
export interface LayoutOptions {
  /** Distance between week columns (X). */
  weekSpacing: number;
  /** Distance between weekday rows (Z). */
  daySpacing: number;
}

export const WEEK_SPACING_MIN = 0.25;
export const WEEK_SPACING_MAX = 2;
export const DAY_SPACING_MIN = 0.5;
export const DAY_SPACING_MAX = 2;

export const DEFAULT_LAYOUT: Readonly<LayoutOptions> = Object.freeze({ weekSpacing: 1, daySpacing: 1 });

export type LayoutPreset = 'original' | 'compact' | 'square';
export const LAYOUT_PRESETS: readonly LayoutPreset[] = ['original', 'compact', 'square'];

const inRange = (v: number, min: number, max: number) => Number.isFinite(v) && v >= min && v <= max;

export function isValidLayout(layout: unknown): layout is LayoutOptions {
  if (typeof layout !== 'object' || layout === null) return false;
  const l = layout as Record<string, unknown>;
  return (
    typeof l.weekSpacing === 'number' &&
    typeof l.daySpacing === 'number' &&
    inRange(l.weekSpacing, WEEK_SPACING_MIN, WEEK_SPACING_MAX) &&
    inRange(l.daySpacing, DAY_SPACING_MIN, DAY_SPACING_MAX)
  );
}

export function assertLayout(layout: LayoutOptions): void {
  if (!isValidLayout(layout)) {
    throw new RangeError(
      `layout must have weekSpacing in [${WEEK_SPACING_MIN}, ${WEEK_SPACING_MAX}] and daySpacing in ` +
        `[${DAY_SPACING_MIN}, ${DAY_SPACING_MAX}], got ${JSON.stringify(layout)}`,
    );
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round2 = (v: number) => Math.round(v * 100) / 100;

/**
 * Spacing for a preset. 'square' depends on the number of weeks: the year is
 * made as close to square as the allowed ranges permit (day rows are widened
 * to the maximum, week columns narrowed to match, never below the minimum).
 */
export function layoutForPreset(preset: LayoutPreset, weeks: number): LayoutOptions {
  switch (preset) {
    case 'original':
      return { ...DEFAULT_LAYOUT };
    case 'compact':
      return { weekSpacing: 0.5, daySpacing: 1 };
    case 'square': {
      const daySpacing = DAY_SPACING_MAX;
      const depth = (DAYS_PER_WEEK - 1) * daySpacing;
      const weekSpacing = weeks > 1 ? clamp(round2(depth / (weeks - 1)), WEEK_SPACING_MIN, WEEK_SPACING_MAX) : 1;
      return { weekSpacing, daySpacing };
    }
  }
}

/** The preset a layout equals for this data, or 'custom'. */
export function matchLayoutPreset(layout: LayoutOptions, weeks: number): LayoutPreset | 'custom' {
  for (const preset of LAYOUT_PRESETS) {
    const p = layoutForPreset(preset, weeks);
    if (Math.abs(p.weekSpacing - layout.weekSpacing) < 1e-6 && Math.abs(p.daySpacing - layout.daySpacing) < 1e-6) {
      return preset;
    }
  }
  return 'custom';
}

/** World-space size of the grid for this layout. */
export function layoutExtent(layout: LayoutOptions, weeks: number): { width: number; depth: number } {
  return { width: Math.max(0, weeks - 1) * layout.weekSpacing, depth: (DAYS_PER_WEEK - 1) * layout.daySpacing };
}
