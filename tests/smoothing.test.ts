import { describe, expect, it } from 'vitest';
import {
  buildHeightmap,
  catmullRom,
  computeHeights,
  INTERPOLATION_FACTOR,
  sampleBicubic,
  smoothHeights,
} from '../src/core';
import { ContributionGeometry } from '../src/geometry/contributionGeometry';
import { buildDenseLayout, writeDenseHeights } from '../src/geometry/dense';
import { createSampleCalendar, loadSamplePreset } from '../src/providers/mock';

const map = buildHeightmap(createSampleCalendar());
const heights = computeHeights(map, 5);

describe('T09 smoothing filter', () => {
  it('returns the original heights exactly at smoothing 0', () => {
    expect(Array.from(smoothHeights(map, heights, 0))).toEqual(Array.from(heights));
  });

  it('never produces NaN or negative heights, and never exceeds the original peak', () => {
    const peak = Math.max(...heights);
    for (const s of [0.05, 0.3, 0.5, 0.75, 1]) {
      const out = smoothHeights(map, heights, s);
      for (const v of out) {
        expect(Number.isNaN(v)).toBe(false);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThanOrEqual(peak + 1e-5);
      }
    }
  });

  it('reduces roughness more as smoothing rises', () => {
    const roughness = (h: Float32Array) => {
      let sum = 0;
      for (let w = 1; w < map.weeks; w++) for (let d = 0; d < 7; d++) {
        const a = w * 7 + d, b = (w - 1) * 7 + d;
        if (map.observed[a] && map.observed[b]) sum += Math.abs(h[a]! - h[b]!);
      }
      return sum;
    };
    const r0 = roughness(smoothHeights(map, heights, 0));
    const r5 = roughness(smoothHeights(map, heights, 0.5));
    const r10 = roughness(smoothHeights(map, heights, 1));
    expect(r5).toBeLessThan(r0);
    expect(r10).toBeLessThan(r5);
  });

  it('keeps missing cells at 0 and does not pull observed cells toward them', () => {
    // Partial first week: the missing cells must not drag their neighbours down.
    const out = smoothHeights(map, heights, 1);
    for (let i = 0; i < map.observed.length; i++) if (!map.observed[i]) expect(out[i]).toBe(0);
    const flat = new Float32Array(heights.length);
    for (let i = 0; i < flat.length; i++) flat[i] = map.observed[i] ? 2 : 0;
    const smoothedFlat = smoothHeights(map, flat, 1);
    for (let i = 0; i < flat.length; i++) if (map.observed[i]) expect(smoothedFlat[i]).toBeCloseTo(2);
  });

  it('never mutates the input or the raw counts', () => {
    const before = Array.from(heights);
    const counts = Array.from(map.counts);
    smoothHeights(map, heights, 1);
    expect(Array.from(heights)).toEqual(before);
    expect(Array.from(map.counts)).toEqual(counts);
  });
});

describe('bicubic interpolation', () => {
  it('Catmull-Rom passes through its control points', () => {
    expect(catmullRom(1, 2, 7, 3, 0)).toBe(2);
    expect(catmullRom(1, 2, 7, 3, 1)).toBe(7);
  });

  it('reproduces grid heights at grid points and stays within the corner range of each quad', () => {
    for (let qw = 0; qw < map.weeks - 1; qw++) {
      for (let qd = 0; qd < 6; qd++) {
        const c = [[qw, qd], [qw + 1, qd], [qw, qd + 1], [qw + 1, qd + 1]].map(([w, d]) => w! * 7 + d!);
        if (!c.every((i) => map.observed[i])) continue;
        expect(sampleBicubic(map, heights, qw, qd, 0, 0)).toBeCloseTo(heights[c[0]!]!, 5);
        expect(sampleBicubic(map, heights, qw, qd, 1, 1)).toBeCloseTo(heights[c[3]!]!, 5);
        const lo = Math.min(...c.map((i) => heights[i]!));
        const hi = Math.max(...c.map((i) => heights[i]!));
        for (const t of [0.25, 0.5, 0.75]) {
          const v = sampleBicubic(map, heights, qw, qd, t, 1 - t);
          expect(v).toBeGreaterThanOrEqual(lo - 1e-6);
          expect(v).toBeLessThanOrEqual(hi + 1e-6);
        }
      }
    }
  });
});

describe('dense (interpolated) surface layout', () => {
  it.each(['year', 'full52', 'long54'] as const)('%s: 4× grid, faces only inside fully observed quads', (name) => {
    const m = buildHeightmap(loadSamplePreset(name));
    const f = INTERPOLATION_FACTOR;
    const layout = buildDenseLayout(m, f);
    expect(layout.cols).toBe((m.weeks - 1) * f + 1);
    expect(layout.rows).toBe(6 * f + 1);

    let quads = 0;
    for (let w = 0; w < m.weeks - 1; w++) for (let d = 0; d < 6; d++) {
      const o = (a: number, b: number) => m.observed[a * 7 + b];
      if (o(w, d) && o(w + 1, d) && o(w, d + 1) && o(w + 1, d + 1)) quads++;
    }
    expect(layout.index.length / 3).toBe(quads * f * f * 2);
    // Every vertex used by a triangle has a source quad.
    for (const v of layout.index) expect(layout.vertexQuad[v]).toBeGreaterThanOrEqual(0);
    // UVs match the coarse formula, so images map the same with or without smoothing.
    expect(Array.from(layout.uvs).every((u) => u >= 0 && u <= 1)).toBe(true);
    expect(layout.uvs[0]).toBe(0);
    expect(layout.uvs[1]).toBe(1);
  });

  it('winds dense triangles to face +Y', () => {
    const layout = buildDenseLayout(map, 4);
    const p = layout.positions;
    for (let t = 0; t < layout.index.length; t += 3) {
      const [a, b, c] = [layout.index[t]!, layout.index[t + 1]!, layout.index[t + 2]!];
      const ux = p[b * 3]! - p[a * 3]!, uz = p[b * 3 + 2]! - p[a * 3 + 2]!;
      const vx = p[c * 3]! - p[a * 3]!, vz = p[c * 3 + 2]! - p[a * 3 + 2]!;
      expect(uz * vx - ux * vz).toBeGreaterThan(0);
    }
  });

  it('puts original grid points at their (filtered) heights and nothing below 0', () => {
    const layout = buildDenseLayout(map, 4);
    writeDenseHeights(map, heights, layout, layout.positions);
    for (let w = 0; w < map.weeks; w++) for (let d = 0; d < 7; d++) {
      const v = w * 4 * layout.rows + d * 4;
      if (layout.vertexQuad[v]! >= 0) expect(layout.positions[v * 3 + 1]).toBeCloseTo(heights[w * 7 + d]!, 5);
    }
    for (let v = 0; v < layout.vertexQuad.length; v++) expect(layout.positions[v * 3 + 1]).toBeGreaterThanOrEqual(0);
  });

  it('handles a single week (no quads) without errors', () => {
    const m = buildHeightmap(loadSamplePreset('singleWeek'));
    const layout = buildDenseLayout(m, 4);
    expect(layout.index.length).toBe(0);
    writeDenseHeights(m, computeHeights(m, 3), layout, layout.positions);
  });
});

describe('ContributionGeometry with smoothing', () => {
  it('keeps Points and Wireframe on the original heights while the surface is smoothed', () => {
    const geo = new ContributionGeometry(map, heights, 0.8);
    expect(geo.isInterpolated).toBe(true);
    const points = geo.points.getAttribute('position');
    geo.layout.pointCells.forEach((cell, p) => expect(points.getY(p)).toBe(heights[cell]));
    const edges = geo.edges.getAttribute('position');
    for (let i = 0; i < heights.length; i++) expect(edges.getY(i)).toBe(heights[i]);
    expect(geo.surface.boundingBox!.max.y).toBeLessThan(Math.max(...heights)); // peaks softened
    geo.dispose();
  });

  it('applies height changes to the smoothed surface in place', () => {
    const geo = new ContributionGeometry(map, heights, 0.5);
    const surface = geo.surface;
    geo.setHeights(computeHeights(map, 0));
    expect(geo.surface).toBe(surface);
    expect(geo.surface.boundingBox!.max.y).toBe(0);
    const normal = geo.surface.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(Number.isNaN(normal.getY(i))).toBe(false);
    geo.dispose();
  });

  it('returns to the exact original surface at smoothing 0', () => {
    const geo = new ContributionGeometry(map, heights, 0.7);
    expect(geo.setSmoothing(0)).toBe(true);
    const pos = geo.surface.getAttribute('position');
    expect(pos.count).toBe(map.weeks * 7);
    for (let i = 0; i < heights.length; i++) expect(pos.getY(i)).toBe(heights[i]);
    expect(geo.setSmoothing(0)).toBe(false);
    geo.dispose();
  });
});
