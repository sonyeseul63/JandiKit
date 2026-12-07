import {
  addDays,
  createRandom,
  groupIntoWeeks,
  normalizeWeeks,
  parseDate,
  weekdayOf,
  type ContributionCalendar,
  type RawContributionDay,
} from '../core';

export const SAMPLE_SEED = 20261202;
/**
 * Fixed one-year window (never "today"), shaped like GitHub's calendar:
 * it starts mid-week and ends mid-week, so the first and last weeks are partial.
 */
export const SAMPLE_FROM = '2025-12-03';
export const SAMPLE_TO = '2026-12-02';

export interface SampleOptions {
  seed?: number;
  from?: string;
  to?: string;
}

const DAY_MS = 86_400_000;

/**
 * Deterministic SAMPLE data (source: 'mock'). This is not anyone's real
 * GitHub activity; the UI must label it as sample data.
 * Goes through the same normalizeWeeks() path a real provider will use.
 */
export function createSampleCalendar(options: SampleOptions = {}): ContributionCalendar {
  const seed = options.seed ?? SAMPLE_SEED;
  const from = options.from ?? SAMPLE_FROM;
  const to = options.to ?? SAMPLE_TO;
  const dayCount = Math.round((parseDate(to) - parseDate(from)) / DAY_MS) + 1;
  if (dayCount < 1) throw new RangeError(`Sample range is empty: ${from}..${to}`);

  const rand = createRandom(seed);
  const phase = rand() * Math.PI * 2;
  const span = Math.max(dayCount / 7, 1);
  const days: RawContributionDay[] = [];
  for (let i = 0; i < dayCount; i++) {
    const date = addDays(from, i);
    const weekday = weekdayOf(date);
    const t = i / 7;
    // Slow "seasonal" wave plus a faster ripple so the terrain has some shape.
    const season = 0.55 + 0.45 * Math.sin((t / span) * Math.PI * 2 + phase);
    const ripple = 0.5 + 0.5 * Math.sin(t * 0.9 + phase * 2);
    const weekend = weekday === 0 || weekday === 6;
    const activity = season * (0.6 + 0.4 * ripple) * (weekend ? 0.45 : 1);
    const active = rand() < 0.2 + 0.75 * activity;
    const count = active ? Math.floor(1 + rand() * 14 * activity + rand() * rand() * 6) : 0;
    days.push({ date, count, weekday });
  }
  return normalizeWeeks(groupIntoWeeks(days), { source: 'mock', from, to });
}

/**
 * Named sample shapes, used by tests and (in dev builds) by `?sample=<name>`
 * to exercise the calendar edge cases in the browser.
 */
const ACTIVITY_PRESETS = {
  zero: () => 0,
  low: (i: number) => i % 5 === 0 ? 1 + i % 3 : 0,
  high: (i: number) => 12 + (i * 7) % 18,
  extreme: (i: number, count: number) => i === 182 ? 1000 : count,
  'forest-review': (i: number, count: number) => count === 0 ? 0 : i % 11 === 0 ? 24 : i % 5 === 0 ? 12 : count,
  missing: (i: number, count: number) => i >= 161 && i < 175 ? null : count,
} satisfies Record<string, (i: number, count: number) => number | null>;

const yearRange = { from: SAMPLE_FROM, to: SAMPLE_TO };

export const SAMPLE_PRESETS = {
  zero: yearRange,
  low: yearRange,
  high: yearRange,
  extreme: yearRange,
  missing: yearRange,
  'forest-review': yearRange,
  /** GitHub-like rolling year: 53 columns, partial first and last week. */
  year: { from: SAMPLE_FROM, to: SAMPLE_TO },
  /** Exactly 52 full weeks (Sunday..Saturday). */
  full52: { from: '2025-12-07', to: '2026-12-05' },
  /** 54 columns: starts on a Saturday, ends on a Sunday. */
  long54: { from: '2025-11-29', to: '2026-11-29' },
  /** A single partial week. */
  singleWeek: { from: '2026-11-29', to: '2026-12-02' },
  /** No days at all — must produce an explicit "empty" error, not a flat plane. */
  empty: null,
} as const satisfies Record<string, { from: string; to: string } | null>;

export type SamplePreset = keyof typeof SAMPLE_PRESETS;

export function isSamplePreset(name: string): name is SamplePreset {
  return Object.prototype.hasOwnProperty.call(SAMPLE_PRESETS, name);
}

export function loadSamplePreset(name: SamplePreset, seed = SAMPLE_SEED): ContributionCalendar {
  const range = SAMPLE_PRESETS[name];
  if (range === null) return normalizeWeeks([], { source: 'mock' }); // throws CalendarValidationError('empty')
  const calendar = createSampleCalendar({ seed, ...range });
  if (!Object.prototype.hasOwnProperty.call(ACTIVITY_PRESETS, name)) return calendar;
  const countFor = ACTIVITY_PRESETS[name as keyof typeof ACTIVITY_PRESETS];
  calendar.weeks = calendar.weeks.map((week, w) => week.map((day, d) => {
    if (!day) return null;
    const count = countFor(w * 7 + d, day.count);
    return count === null ? null : { ...day, count };
  }));
  return calendar;
}
