/**
 * Pure pixel generators for the procedural textures (no Three.js, no DOM),
 * so they are deterministic and unit-testable. All output is RGBA8, row 0 at
 * the bottom (v = 0), matching THREE.DataTexture with flipY = false.
 */
import { createRandom, type Heightmap } from '../core';

export interface PixelImage {
  width: number;
  height: number;
  data: Uint8Array;
}

export type RGB = readonly [number, number, number];

export function hexToRgb(hex: string): RGB {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new RangeError(`Expected #rrggbb, got ${hex}`);
  const n = parseInt(m[1]!, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

function setPixel(img: PixelImage, x: number, y: number, c: RGB): void {
  const i = (y * img.width + x) * 4;
  img.data[i] = Math.max(0, Math.min(255, Math.round(c[0])));
  img.data[i + 1] = Math.max(0, Math.min(255, Math.round(c[1])));
  img.data[i + 2] = Math.max(0, Math.min(255, Math.round(c[2])));
  img.data[i + 3] = 255;
}

/* ------------------------------------------------------------------ Ocean */

/** Deep water → shallow → crest foam. Stops at normalized count level. */
export const OCEAN_RAMP: ReadonlyArray<readonly [number, RGB]> = [
  [0, hexToRgb('#0a2540')],
  [0.15, hexToRgb('#0f4c81')],
  [0.45, hexToRgb('#1f8acb')],
  [0.75, hexToRgb('#56c8e8')],
  [1, hexToRgb('#e6fbff')],
];

export function oceanColor(level: number): RGB {
  const t = Math.max(0, Math.min(1, Number.isFinite(level) ? level : 0));
  for (let i = 1; i < OCEAN_RAMP.length; i++) {
    const [t1, c1] = OCEAN_RAMP[i]!;
    const [t0, c0] = OCEAN_RAMP[i - 1]!;
    if (t <= t1) return mix(c0, c1, (t - t0) / (t1 - t0));
  }
  return OCEAN_RAMP[OCEAN_RAMP.length - 1]![1];
}

/**
 * One texel per grid cell, coloured by the cell's *count* level
 * (count / maxCount) — independent of heightScale, so the colour of a day
 * never changes when the height slider moves. Row r holds weekday 6 - r
 * (v = 1 - weekday/6). Missing cells get the deep colour; no face uses them.
 */
export function createOceanLevelPixels(map: Heightmap): PixelImage {
  const img: PixelImage = { width: map.weeks, height: map.days, data: new Uint8Array(map.weeks * map.days * 4) };
  for (let w = 0; w < map.weeks; w++) {
    for (let d = 0; d < map.days; d++) {
      const i = w * map.days + d;
      const level = map.observed[i] && map.maxCount > 0 ? map.counts[i]! / map.maxCount : 0;
      setPixel(img, w, map.days - 1 - d, oceanColor(level));
    }
  }
  return img;
}

/**
 * UV transform that puts each vertex exactly on its texel centre:
 * u' = u * (n-1)/n + 0.5/n (and the same for v with 7 rows).
 */
export function texelCentreTransform(columns: number, rows: number) {
  return {
    repeatX: (columns - 1) / columns,
    offsetX: 0.5 / columns,
    repeatY: (rows - 1) / rows,
    offsetY: 0.5 / rows,
  };
}

/* ----------------------------------------------------------------- Carpet */

/** Self-made kilim-style palette (no third-party asset, no licence needed). */
export const CARPET_PALETTE = {
  field: hexToRgb('#8c2131'),
  border: hexToRgb('#1d2944'),
  line: hexToRgb('#e8d6a3'),
  gold: hexToRgb('#d39b3f'),
  ink: hexToRgb('#1d2944'),
} as const;

export const CARPET_CELL_PX = 16;

/**
 * A woven rug laid over the whole surface: navy border, cream guard line and
 * a row of stepped lozenges along the weeks, with a twill weave and fibre noise.
 * Width scales with the number of weeks so motifs keep their proportions.
 */
export function createCarpetPixels(weeks: number, days = 7, cellPx = CARPET_CELL_PX, seed = 7): PixelImage {
  const width = Math.max(1, weeks) * cellPx;
  const height = days * cellPx;
  const img: PixelImage = { width, height, data: new Uint8Array(width * height * 4) };
  const rand = createRandom(seed);
  const P = CARPET_PALETTE;

  const border = Math.max(2, Math.round(cellPx * 0.6));
  const guard = Math.max(1, Math.round(cellPx * 0.2));
  const inner = border + guard;
  const midY = (height - 1) / 2;
  const half = Math.max(4, (height - 2 * inner) / 2 - cellPx * 0.4); // lozenge half-size
  const step = Math.max(2, Math.round(cellPx / 4)); // stepped (kilim) edges
  const pitch = Math.max(half * 2 + cellPx, cellPx * 4);
  const fieldWidth = width - 2 * inner;
  const motifs = Math.max(1, Math.floor(fieldWidth / pitch));
  const start = inner + (fieldWidth - motifs * pitch) / 2 + pitch / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const edge = Math.min(x, y, width - 1 - x, height - 1 - y);
      let c: RGB;
      if (edge < border) {
        c = (x + y) % (cellPx * 2) < 3 ? P.line : P.border; // small diagonal ticks in the border
      } else if (edge < inner) {
        c = P.line;
      } else {
        c = P.field;
        const k = Math.round((x - start) / pitch);
        if (k >= 0 && k < motifs) {
          const cx = start + k * pitch;
          // Quantise to steps for the stepped kilim look.
          const dx = Math.floor(Math.abs(x - cx) / step) * step;
          const dy = Math.floor(Math.abs(y - midY) / step) * step;
          const r = (dx + dy) / half;
          if (r <= 1) c = r > 0.8 ? P.line : r > 0.55 ? P.gold : r > 0.3 ? P.ink : r > 0.12 ? P.line : P.gold;
        }
      }
      // Twill weave + fibre noise.
      const weave = (x + 2 * y) % 4 < 2 ? 1.06 : 0.94;
      const fibre = 0.92 + rand() * 0.16;
      setPixel(img, x, y, [c[0] * weave * fibre, c[1] * weave * fibre, c[2] * weave * fibre]);
    }
  }
  return img;
}

/* ------------------------------------------------------------ Placeholder */

/** Neutral checkerboard shown in Image mode until the user picks an image. */
export function createPlaceholderPixels(weeks: number, days = 7, cellPx = 8): PixelImage {
  const width = Math.max(1, weeks) * cellPx;
  const height = days * cellPx;
  const img: PixelImage = { width, height, data: new Uint8Array(width * height * 4) };
  const a = hexToRgb('#3a414c');
  const b = hexToRgb('#2b3038');
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      setPixel(img, x, y, (Math.floor(x / cellPx) + Math.floor(y / cellPx)) % 2 ? a : b);
    }
  }
  return img;
}
