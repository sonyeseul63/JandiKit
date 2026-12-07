export type ContributionLevel = 0 | 1 | 2 | 3 | 4;
export type ContributionCuts = readonly [number, number, number];
export type ContributionMapping = { mode: 'adaptive' | 'absolute' | 'custom'; cuts: ContributionCuts };
export const ABSOLUTE_CUTS: ContributionCuts = [3, 9, 19];
export const DEFAULT_MAPPING: ContributionMapping = { mode: 'absolute', cuts: ABSOLUTE_CUTS };
export const GROWTH_POLICY = { version: 'soft-v1', halfGrowthAfter20: 20 } as const;

export function validCustomCuts(value: unknown): value is ContributionCuts {
  return Array.isArray(value) && value.length === 3 && value.every((n) => Number.isSafeInteger(n) && n >= 1)
    && value[0] < value[1] && value[1] < value[2];
}

export function sanitizeMapping(raw: unknown): ContributionMapping {
  const value = raw as Partial<ContributionMapping> | null | undefined;
  const mode = value?.mode;
  return {
    mode: mode === 'custom' || mode === 'adaptive' ? mode : DEFAULT_MAPPING.mode,
    cuts: validCustomCuts(value?.cuts) ? [...value.cuts] : [...ABSOLUTE_CUTS],
  };
}

export function contributionCuts(counts: Iterable<number>, mapping: ContributionMapping): ContributionCuts {
  if (mapping.mode === 'absolute') return ABSOLUTE_CUTS;
  if (mapping.mode === 'custom') {
    if (!validCustomCuts(mapping.cuts)) throw new RangeError('Custom level limits must be increasing positive integers.');
    return mapping.cuts;
  }
  const positive = Array.from(counts).filter((n) => n > 0).sort((a, b) => a - b);
  return [0.25, 0.5, 0.75].map((q) => positive[Math.ceil(positive.length * q) - 1] ?? 0) as [number, number, number];
}

export function levelFor(count: number, [low, middle, high]: ContributionCuts): ContributionLevel {
  if (count <= 0) return 0;
  if (count <= low) return 1;
  if (count <= middle) return 2;
  if (count <= high) return 3;
  return 4;
}

const SIZE_ANCHORS = [
  [0, 0, 0], [1, 0.15, 0.10], [3, 0.30, 0.19], [4, 0.35, 0.23],
  [9, 0.65, 0.39], [10, 0.70, 0.40], [19, 1.10, 0.67], [20, 1.20, 0.69],
] as const;

/** Continuous size curves indexed only by actual count. Level and palette do not set height. */
export function contributionGrowth(count: number, halfGrowth = GROWTH_POLICY.halfGrowthAfter20 as number): { height: number; width: number } {
  if (count <= 0) return { height: 0, width: 0 };
  if (count > 20) {
    const extra = count - 20;
    const t = extra / (extra + halfGrowth);
    return { height: 1.20 + 1.20 * t, width: 0.69 + 0.55 * t };
  }
  const i = SIZE_ANCHORS.findIndex(([n]) => count <= n);
  const [a, h0, w0] = SIZE_ANCHORS[i - 1]!;
  const [b, h1, w1] = SIZE_ANCHORS[i]!;
  const t = (count - a) / (b - a);
  return { height: h0 + t * (h1 - h0), width: w0 + t * (w1 - w0) };
}
