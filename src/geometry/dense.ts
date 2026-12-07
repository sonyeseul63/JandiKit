import { sampleBicubic, type Heightmap } from '../core';
import { cellX, cellZ, DEFAULT_SPACING, type GridSpacing } from './grid';

/**
 * Pure layout of the interpolated surface used when smoothing > 0.
 * Dense vertex (X, Y) sits at grid position (X / factor, Y / factor).
 * UVs use the same formula as the coarse grid (u = x/(weeks-1), v = 1 - y/6),
 * so textures and images map identically with or without smoothing.
 */
export interface DenseLayout {
  readonly factor: number;
  readonly cols: number;
  readonly rows: number;
  readonly positions: Float32Array;
  readonly uvs: Float32Array;
  readonly index: Uint32Array;
  /** Fully observed quad (qw, qd) each dense vertex samples from, or -1 if unused. */
  readonly vertexQuad: Int32Array;
}

function quadObserved(map: Heightmap, qw: number, qd: number): boolean {
  if (qw < 0 || qd < 0 || qw >= map.weeks - 1 || qd >= map.days - 1) return false;
  const o = (w: number, d: number) => map.observed[w * map.days + d] === 1;
  return o(qw, qd) && o(qw + 1, qd) && o(qw, qd + 1) && o(qw + 1, qd + 1);
}

export function buildDenseLayout(map: Heightmap, factor: number, spacing: GridSpacing = DEFAULT_SPACING): DenseLayout {
  if (!Number.isInteger(factor) || factor < 1) throw new RangeError('factor must be an integer >= 1');
  const cols = Math.max(0, map.weeks - 1) * factor + 1;
  const rows = (map.days - 1) * factor + 1;
  const count = cols * rows;
  const positions = new Float32Array(count * 3);
  const uvs = new Float32Array(count * 2);
  const vertexQuad = new Int32Array(count).fill(-1);
  const quadsW = map.weeks - 1;

  for (let X = 0; X < cols; X++) {
    for (let Y = 0; Y < rows; Y++) {
      const v = X * rows + Y;
      const gx = X / factor;
      const gy = Y / factor;
      positions[v * 3] = cellX(gx, map.weeks, spacing);
      positions[v * 3 + 2] = cellZ(gy, map.days, spacing);
      uvs[v * 2] = map.weeks > 1 ? gx / (map.weeks - 1) : 0.5;
      uvs[v * 2 + 1] = 1 - gy / (map.days - 1);
      // Pick a fully observed quad touching this vertex (prefer the one it lies in).
      const fw = Math.floor(gx);
      const fd = Math.floor(gy);
      for (const [qw, qd] of [[fw, fd], [fw - 1, fd], [fw, fd - 1], [fw - 1, fd - 1]] as const) {
        const cw = Math.min(qw, quadsW - 1);
        const cd = Math.min(qd, map.days - 2);
        if (gx >= cw && gx <= cw + 1 && gy >= cd && gy <= cd + 1 && quadObserved(map, cw, cd)) {
          vertexQuad[v] = cw * map.days + cd;
          break;
        }
      }
    }
  }

  const tris: number[] = [];
  for (let X = 0; X + 1 < cols; X++) {
    for (let Y = 0; Y + 1 < rows; Y++) {
      if (!quadObserved(map, Math.floor(X / factor), Math.floor(Y / factor))) continue;
      const a = X * rows + Y;
      const b = a + 1; // Y + 1
      const c = a + rows; // X + 1
      const e = c + 1;
      tris.push(a, b, c, b, e, c); // +Y facing, same winding as the coarse grid
    }
  }
  return { factor, cols, rows, positions, uvs, index: Uint32Array.from(tris), vertexQuad };
}

/** Writes interpolated Y for every dense vertex (unused vertices get 0). */
export function writeDenseHeights(map: Heightmap, heights: Float32Array, layout: DenseLayout, positions: Float32Array): void {
  const { rows, factor, vertexQuad } = layout;
  for (let v = 0; v < vertexQuad.length; v++) {
    const q = vertexQuad[v]!;
    if (q < 0) {
      positions[v * 3 + 1] = 0;
      continue;
    }
    const qw = Math.floor(q / map.days);
    const qd = q % map.days;
    const X = Math.floor(v / rows);
    const Y = v % rows;
    positions[v * 3 + 1] = sampleBicubic(map, heights, qw, qd, X / factor - qw, Y / factor - qd);
  }
}
