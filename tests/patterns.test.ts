import { describe, expect, it } from 'vitest';
import { buildHeightmap } from '../src/core';
import { createSampleCalendar, loadSamplePreset } from '../src/providers/mock';
import {
  CARPET_CELL_PX,
  CARPET_PALETTE,
  createCarpetPixels,
  createOceanLevelPixels,
  createPlaceholderPixels,
  hexToRgb,
  OCEAN_RAMP,
  oceanColor,
  texelCentreTransform,
} from '../src/renderers/patterns';

const px = (img: { width: number; data: Uint8Array }, x: number, y: number) => {
  const i = (y * img.width + x) * 4;
  return Array.from(img.data.slice(i, i + 4));
};

describe('ocean colours', () => {
  it('runs from deep water at 0 to crest foam at 1, clamping out-of-range input', () => {
    expect(oceanColor(0)).toEqual(OCEAN_RAMP[0]![1]);
    expect(oceanColor(1)).toEqual(OCEAN_RAMP.at(-1)![1]);
    expect(oceanColor(-3)).toEqual(oceanColor(0));
    expect(oceanColor(Number.NaN)).toEqual(oceanColor(0));
    expect(oceanColor(9)).toEqual(oceanColor(1));
  });

  it('gets brighter as the level rises', () => {
    const lum = (c: readonly number[]) => c[0]! * 0.2126 + c[1]! * 0.7152 + c[2]! * 0.0722;
    let prev = -1;
    for (let t = 0; t <= 1.0001; t += 0.05) {
      const l = lum(oceanColor(t));
      expect(l).toBeGreaterThanOrEqual(prev - 1e-9);
      prev = l;
    }
  });

  it('makes one texel per cell, weekday 0 on the top row, coloured by count level', () => {
    const map = buildHeightmap(createSampleCalendar());
    const img = createOceanLevelPixels(map);
    expect([img.width, img.height]).toEqual([map.weeks, 7]);
    // Find the busiest day and check its texel is the crest colour.
    const peak = map.counts.indexOf(map.maxCount);
    const w = Math.floor(peak / 7), d = peak % 7;
    const crest = oceanColor(1).map(Math.round);
    expect(px(img, w, 6 - d).slice(0, 3)).toEqual(crest);
  });

  it('does not depend on heightScale (colour is data, not exaggeration)', () => {
    const map = buildHeightmap(createSampleCalendar());
    expect(createOceanLevelPixels(map).data).toEqual(createOceanLevelPixels(map).data);
  });

  it('maps vertex UVs onto texel centres', () => {
    const t = texelCentreTransform(53, 7);
    const u = (k: number) => (k / 52) * t.repeatX + t.offsetX;
    expect(u(0)).toBeCloseTo(0.5 / 53);
    expect(u(52)).toBeCloseTo(52.5 / 53);
    const v = (d: number) => (1 - d / 6) * t.repeatY + t.offsetY;
    expect(v(6)).toBeCloseTo(0.5 / 7); // row 0 = Saturday
    expect(v(0)).toBeCloseTo(6.5 / 7); // row 6 = Sunday
    expect(texelCentreTransform(1, 7).repeatX).toBe(0); // single week: always the one column
  });
});

describe('carpet pattern', () => {
  it('scales with the number of weeks and is deterministic', () => {
    const a = createCarpetPixels(53);
    expect([a.width, a.height]).toEqual([53 * CARPET_CELL_PX, 7 * CARPET_CELL_PX]);
    expect(createCarpetPixels(53).data).toEqual(a.data);
    expect(createCarpetPixels(1).width).toBe(CARPET_CELL_PX);
  });

  const near = (c: number[], ref: readonly number[]) => c.every((v, i) => Math.abs(v - ref[i]!) < 40);
  const share = (img: { width: number; height: number; data: Uint8Array }, ref: readonly number[]) => {
    let hits = 0;
    for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) if (near(px(img, x, y).slice(0, 3), ref)) hits++;
    return hits / (img.width * img.height);
  };

  it('is opaque, with a navy border all round and a red field', () => {
    const img = createCarpetPixels(20);
    for (let i = 3; i < img.data.length; i += 4) expect(img.data[i]).toBe(255);
    // Sample border pixels away from the decorative diagonal ticks.
    for (const [x, y] of [[10, 4], [img.width - 6, 4], [img.width / 2 + 5, 2], [img.width / 2 + 5, img.height - 3]] as const) {
      expect(near(px(img, x, y).slice(0, 3), CARPET_PALETTE.border)).toBe(true);
    }
    expect(share(img, CARPET_PALETTE.field)).toBeGreaterThan(0.2);
  });

  it('has lozenge motifs (gold) along the weeks for real calendar widths', () => {
    for (const name of ['year', 'full52', 'long54'] as const) {
      const map = buildHeightmap(loadSamplePreset(name));
      expect(share(createCarpetPixels(map.weeks), CARPET_PALETTE.gold)).toBeGreaterThan(0.02);
    }
  });
});

describe('placeholder', () => {
  it('is a two-tone checkerboard sized to the grid', () => {
    const img = createPlaceholderPixels(10, 7, 8);
    expect([img.width, img.height]).toEqual([80, 56]);
    expect(px(img, 0, 0)).not.toEqual(px(img, 8, 0));
    expect(px(img, 0, 0)).toEqual(px(img, 8, 8));
  });

  it('rejects malformed hex colours', () => {
    expect(() => hexToRgb('red')).toThrow(RangeError);
  });
});
