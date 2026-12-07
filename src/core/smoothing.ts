import type { Heightmap } from './heightmap';

/**
 * Display-only smoothing (docs/04 "보간"). The raw counts in the Heightmap are
 * never changed; these functions only produce derived heights for the surface.
 */
export const SMOOTHING_MIN = 0;
export const SMOOTHING_MAX = 1;
/** Surface vertices per original cell edge when smoothing > 0 (upper limit from docs/04). */
export const INTERPOLATION_FACTOR = 4;

export function assertSmoothing(smoothing: number): void {
  if (!Number.isFinite(smoothing) || smoothing < SMOOTHING_MIN || smoothing > SMOOTHING_MAX) {
    throw new RangeError(`smoothing must be a finite number in [${SMOOTHING_MIN}, ${SMOOTHING_MAX}], got ${smoothing}`);
  }
}

// 3×3 kernel (centre 4, edges 2, corners 1), applied only over observed cells.
const KERNEL: ReadonlyArray<readonly [number, number, number]> = [
  [-1, -1, 1], [0, -1, 2], [1, -1, 1],
  [-1, 0, 2], [0, 0, 4], [1, 0, 2],
  [-1, 1, 1], [0, 1, 2], [1, 1, 1],
];

/**
 * Weighted neighbour average blended with the original value:
 *   h' = (1 - s) · h + s · kernelAverage(h over observed neighbours)
 * repeated 1–3 passes as s grows. Missing neighbours are excluded (never
 * treated as 0), missing cells stay 0, and since every step is a convex
 * combination of non-negative heights the result is never negative or NaN.
 * s = 0 returns an exact copy.
 */
export function smoothHeights(map: Heightmap, heights: Float32Array, smoothing: number, out?: Float32Array): Float32Array {
  assertSmoothing(smoothing);
  const cells = map.weeks * map.days;
  if (heights.length !== cells) throw new RangeError('heights length does not match heightmap');
  const result = out ?? new Float32Array(cells);
  result.set(heights);
  if (smoothing === 0) return result;

  const passes = 1 + Math.min(2, Math.floor(smoothing * 3));
  let src = Float32Array.from(heights);
  for (let pass = 0; pass < passes; pass++) {
    for (let w = 0; w < map.weeks; w++) {
      for (let d = 0; d < map.days; d++) {
        const i = w * map.days + d;
        if (!map.observed[i]) {
          result[i] = 0;
          continue;
        }
        let sum = 0;
        let weight = 0;
        for (const [dw, dd, k] of KERNEL) {
          const ww = w + dw;
          const nd = d + dd;
          if (ww < 0 || ww >= map.weeks || nd < 0 || nd >= map.days) continue;
          const j = ww * map.days + nd;
          if (!map.observed[j]) continue;
          sum += src[j]! * k;
          weight += k;
        }
        const avg = sum / weight; // weight >= 4: the cell itself is observed
        result[i] = Math.max(0, (1 - smoothing) * src[i]! + smoothing * avg);
      }
    }
    src = Float32Array.from(result);
  }
  return result;
}

/** Catmull-Rom spline through p1 (t=0) and p2 (t=1). */
export function catmullRom(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

/**
 * Height at a fractional grid position inside the fully observed quad
 * (qw, qd)–(qw+1, qd+1), using bicubic Catmull-Rom over the 4×4 neighbourhood.
 * Unavailable neighbours (missing / outside) fall back to the nearest quad
 * corner. The result is clamped to the quad corners' range, so interpolation
 * never invents peaks, dips or negative heights that the data does not have.
 */
export function sampleBicubic(map: Heightmap, heights: Float32Array, qw: number, qd: number, tx: number, ty: number): number {
  const at = (w: number, d: number): number => {
    const ok = w >= 0 && w < map.weeks && d >= 0 && d < map.days && map.observed[w * map.days + d];
    if (ok) return heights[w * map.days + d]!;
    const cw = Math.min(qw + 1, Math.max(qw, w));
    const cd = Math.min(qd + 1, Math.max(qd, d));
    return heights[cw * map.days + cd]!;
  };
  const rows: number[] = [];
  for (let dd = -1; dd <= 2; dd++) {
    rows.push(catmullRom(at(qw - 1, qd + dd), at(qw, qd + dd), at(qw + 1, qd + dd), at(qw + 2, qd + dd), tx));
  }
  const v = catmullRom(rows[0]!, rows[1]!, rows[2]!, rows[3]!, ty);
  const c = [at(qw, qd), at(qw + 1, qd), at(qw, qd + 1), at(qw + 1, qd + 1)];
  return Math.min(Math.max(...c), Math.max(Math.min(...c), v));
}
