import type { ContributionLevel } from './contributionPolicy';
import { DAYS_PER_WEEK, HEIGHT_SCALE_MAX, HEIGHT_SCALE_MIN, type ContributionCalendar } from './types';
import { validateCalendar } from './calendar';
import { addDays } from './date';

/**
 * Linear height function (docs/04): count / maxCount * heightScale, 0 when maxCount is 0.
 * Non-decreasing in count, 0 for count 0, never NaN.
 */
export function heightFor(count: number, maxCount: number, heightScale: number): number {
  assertHeightScale(heightScale);
  if (!(maxCount > 0) || count <= 0) return 0;
  return (Math.min(count, maxCount) / maxCount) * heightScale;
}

export function assertHeightScale(heightScale: number): void {
  if (!Number.isFinite(heightScale) || heightScale < HEIGHT_SCALE_MIN || heightScale > HEIGHT_SCALE_MAX) {
    throw new RangeError(
      `heightScale must be a finite number in [${HEIGHT_SCALE_MIN}, ${HEIGHT_SCALE_MAX}], got ${heightScale}`,
    );
  }
}

/**
 * week x weekday grid of raw values. Cell index = week * 7 + weekday.
 * The original counts are kept separately from any derived heights so that
 * display options (height scale, later smoothing) never alter the data.
 */
export interface Heightmap {
  readonly weeks: number;
  readonly days: typeof DAYS_PER_WEEK;
  /** Raw counts; 0 for missing cells (check `observed`). */
  readonly counts: Int32Array;
  /** 1 if the cell has real data, 0 if it is missing (null). */
  readonly observed: Uint8Array;
  /** Date string per cell, null when missing. */
  readonly dates: ReadonlyArray<string | null>;
  /** Sunday date of each week column (also defined for partial weeks). */
  readonly colors: ReadonlyArray<string | undefined>;
  readonly sourceLevels: Int8Array;
  readonly weekStarts: ReadonlyArray<string>;
  readonly maxCount: number;
}

/** A real observed day at a grid cell. */
export interface ObservedCell {
  week: number;
  weekday: number;
  date: string;
  count: number;
}

/**
 * Returns the real date/count of a cell, or null if the cell is missing.
 * Never returns a value for a missing cell, so callers cannot mistake a gap for a 0.
 */
export function observedCell(map: Heightmap, week: number, weekday: number): ObservedCell | null {
  if (!Number.isInteger(week) || !Number.isInteger(weekday)) return null;
  if (week < 0 || week >= map.weeks || weekday < 0 || weekday >= map.days) return null;
  const i = week * map.days + weekday;
  const date = map.dates[i];
  if (!map.observed[i] || !date) return null;
  return { week, weekday, date, count: map.counts[i]! };
}

export function buildHeightmap(calendar: ContributionCalendar): Heightmap {
  validateCalendar(calendar);
  const weeks = calendar.weeks.length;
  const size = weeks * DAYS_PER_WEEK;
  const counts = new Int32Array(size);
  const observed = new Uint8Array(size);
  const colors: Array<string | undefined> = Array(size);
  const sourceLevels = new Int8Array(size).fill(-1);
  const dates: Array<string | null> = new Array<string | null>(size).fill(null);
  let maxCount = 0;
  let anchor: string | null = null;
  calendar.weeks.forEach((week, w) => {
    week.forEach((day, d) => {
      if (!day) return;
      const i = w * DAYS_PER_WEEK + d;
      counts[i] = day.count;
      observed[i] = 1;
      dates[i] = day.date;
      colors[i] = day.color;
      sourceLevels[i] = day.level ?? -1;
      anchor ??= addDays(day.date, -i);
      if (day.count > maxCount) maxCount = day.count;
    });
  });
  // validateCalendar guarantees at least one observed day, so anchor is set.
  const weekStarts = Array.from({ length: weeks }, (_, w) => addDays(anchor!, w * DAYS_PER_WEEK));
  return { weeks, days: DAYS_PER_WEEK, counts, observed, dates, colors, sourceLevels, weekStarts, maxCount };
}

/** Heights for every cell (missing cells get 0, but are never drawn as data). */
export function computeHeights(map: Heightmap, heightScale: number, out?: Float32Array): Float32Array {
  assertHeightScale(heightScale);
  const heights = out ?? new Float32Array(map.counts.length);
  for (let i = 0; i < map.counts.length; i++) {
    heights[i] = map.observed[i] ? heightFor(map.counts[i]!, map.maxCount, heightScale) : 0;
  }
  return heights;
}


export function sourceLevel(map: Heightmap, week: number, weekday: number): ContributionLevel | undefined {
  const level = map.sourceLevels[week * map.days + weekday];
  return level !== undefined && level >= 0 ? level as ContributionLevel : undefined;
}
