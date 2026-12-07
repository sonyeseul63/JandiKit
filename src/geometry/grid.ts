import type { Heightmap } from '../core';

/**
 * Pure array layout of the contribution grid (no Three.js), so index/winding
 * and coordinate rules can be unit-tested directly (T05).
 *
 *   x = weekIndex * spacingX, z = weekday * spacingZ, y = height
 *   X/Z centred on the origin, Y = 0 is the base plane.
 */
export interface GridSpacing {
  x: number;
  z: number;
}

export const DEFAULT_SPACING: Readonly<GridSpacing> = Object.freeze({ x: 1, z: 1 });

export interface GridLayout {
  /** One vertex per cell (week * 7 + weekday), including missing cells. */
  readonly surfacePositions: Float32Array;
  readonly surfaceUvs: Float32Array;
  /** Two triangles per quad whose four corners are all observed. Normals face +Y. */
  readonly surfaceIndex: Uint32Array;
  /** Quad-grid edges (no diagonals) between two observed neighbours. */
  readonly edgeIndex: Uint32Array;
  /** One point per observed cell. */
  readonly pointPositions: Float32Array;
  /** Cell index for each point, so a point maps back to its real date/count. */
  readonly pointCells: Uint32Array;
  readonly width: number;
  readonly depth: number;
}

export function cellX(week: number, weeks: number, spacing: GridSpacing): number {
  return (week - (weeks - 1) / 2) * spacing.x;
}

export function cellZ(day: number, days: number, spacing: GridSpacing): number {
  return (day - (days - 1) / 2) * spacing.z;
}

export function buildGridLayout(
  map: Heightmap,
  heights: Float32Array,
  spacing: GridSpacing = DEFAULT_SPACING,
): GridLayout {
  const { weeks, days, observed } = map;
  const cells = weeks * days;
  if (heights.length !== cells) throw new RangeError('heights length does not match heightmap');

  const surfacePositions = new Float32Array(cells * 3);
  const surfaceUvs = new Float32Array(cells * 2);
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < days; d++) {
      const i = w * days + d;
      surfacePositions[i * 3] = cellX(w, weeks, spacing);
      surfacePositions[i * 3 + 1] = heights[i]!;
      surfacePositions[i * 3 + 2] = cellZ(d, days, spacing);
      // docs/04: u = xIndex/(weeks-1), v = 1 - weekday/6; guard a zero denominator.
      surfaceUvs[i * 2] = weeks > 1 ? w / (weeks - 1) : 0.5;
      surfaceUvs[i * 2 + 1] = days > 1 ? 1 - d / (days - 1) : 0.5;
    }
  }

  const tris: number[] = [];
  const edges: number[] = [];
  const at = (w: number, d: number) => w * days + d;
  for (let w = 0; w < weeks; w++) {
    for (let d = 0; d < days; d++) {
      const a = at(w, d);
      if (!observed[a]) continue;
      if (d + 1 < days && observed[at(w, d + 1)]) edges.push(a, at(w, d + 1));
      if (w + 1 < weeks && observed[at(w + 1, d)]) edges.push(a, at(w + 1, d));
      if (w + 1 < weeks && d + 1 < days) {
        const b = at(w, d + 1);
        const c = at(w + 1, d);
        const e = at(w + 1, d + 1);
        // Skip any face that touches a missing cell instead of inventing a 0.
        if (observed[b] && observed[c] && observed[e]) {
          // (a, b, c) and (b, e, c): counter-clockwise seen from +Y => normal up.
          tris.push(a, b, c, b, e, c);
        }
      }
    }
  }

  const pointCellsList: number[] = [];
  for (let i = 0; i < cells; i++) if (observed[i]) pointCellsList.push(i);
  const pointCells = Uint32Array.from(pointCellsList);
  const pointPositions = new Float32Array(pointCells.length * 3);
  pointCells.forEach((cell, p) => {
    pointPositions[p * 3] = surfacePositions[cell * 3]!;
    pointPositions[p * 3 + 1] = surfacePositions[cell * 3 + 1]!;
    pointPositions[p * 3 + 2] = surfacePositions[cell * 3 + 2]!;
  });

  return {
    surfacePositions,
    surfaceUvs,
    surfaceIndex: Uint32Array.from(tris),
    edgeIndex: Uint32Array.from(edges),
    pointPositions,
    pointCells,
    width: (weeks - 1) * spacing.x,
    depth: (days - 1) * spacing.z,
  };
}

/**
 * The real observed day closest to a world-space point on the grid (by X/Z),
 * or null if that cell is missing or the point lies off the grid. Used for
 * hover/tap inspection: whatever was hit (a smoothed surface, a line, a point),
 * the answer is always an actual day — never an interpolated value.
 */
export function nearestObservedCell(
  map: Heightmap,
  x: number,
  z: number,
  spacing: GridSpacing = DEFAULT_SPACING,
): { week: number; weekday: number } | null {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
  const week = Math.round(x / spacing.x + (map.weeks - 1) / 2);
  const weekday = Math.round(z / spacing.z + (map.days - 1) / 2);
  if (week < 0 || week >= map.weeks || weekday < 0 || weekday >= map.days) return null;
  return map.observed[week * map.days + weekday] ? { week, weekday } : null;
}
