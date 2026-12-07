import { describe, expect, it } from 'vitest';
import { buildHeightmap, computeHeights, type Heightmap } from '../src/core';
import { ContributionGeometry } from '../src/geometry/contributionGeometry';
import { buildGridLayout, type GridLayout } from '../src/geometry/grid';
import { createSampleCalendar, loadSamplePreset, type SamplePreset } from '../src/providers/mock';

/** Y component of (b - a) x (c - a); positive means the triangle faces +Y. */
function triangleNormalY(pos: Float32Array, a: number, b: number, c: number): number {
  const ux = pos[b * 3]! - pos[a * 3]!, uz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
  const vx = pos[c * 3]! - pos[a * 3]!, vz = pos[c * 3 + 2]! - pos[a * 3 + 2]!;
  return uz * vx - ux * vz;
}

/** Independent reference counts, computed straight from the observed mask. */
function expectedCounts(map: Heightmap) {
  const o = (w: number, d: number) => map.observed[w * 7 + d] === 1;
  let quads = 0, edges = 0;
  for (let w = 0; w < map.weeks; w++) {
    for (let d = 0; d < 7; d++) {
      if (!o(w, d)) continue;
      if (d < 6 && o(w, d + 1)) edges++;
      if (w + 1 < map.weeks && o(w + 1, d)) edges++;
      if (w + 1 < map.weeks && d < 6 && o(w, d + 1) && o(w + 1, d) && o(w + 1, d + 1)) quads++;
    }
  }
  return { triangles: quads * 2, edges, points: map.observed.reduce((s, v) => s + v, 0) };
}

/** The geometry contract every layout must satisfy (docs/04). */
function expectContract(map: Heightmap, heights: Float32Array, layout: GridLayout) {
  const cells = map.weeks * 7;
  const ref = expectedCounts(map);
  expect(layout.surfacePositions.length).toBe(cells * 3);
  expect(layout.surfaceUvs.length).toBe(cells * 2);
  expect(layout.surfaceIndex.length / 3).toBe(ref.triangles);
  expect(layout.edgeIndex.length / 2).toBe(ref.edges);
  expect(layout.pointPositions.length / 3).toBe(ref.points);
  // Nothing drawn may reference a missing day.
  for (const i of layout.surfaceIndex) expect(map.observed[i]).toBe(1);
  for (const i of layout.edgeIndex) expect(map.observed[i]).toBe(1);
  layout.pointCells.forEach((cell, p) => {
    expect(map.observed[cell]).toBe(1);
    expect(layout.pointPositions[p * 3 + 1]).toBe(heights[cell]);
  });
  expect(Array.from(layout.surfacePositions).every(Number.isFinite)).toBe(true);
  expect(Array.from(layout.surfaceUvs).every((v) => v >= 0 && v <= 1)).toBe(true);
}

describe('T05 grid coordinates and index (full 52 weeks)', () => {
  const map = buildHeightmap(loadSamplePreset('full52'));
  const heights = computeHeights(map, 3);
  const layout = buildGridLayout(map, heights);
  const vertexCount = map.weeks * 7;

  it('satisfies the geometry contract', () => expectContract(map, heights, layout));

  it('has 2 triangles per quad and quad-grid edges without diagonals', () => {
    expect(layout.surfaceIndex.length).toBe((map.weeks - 1) * 6 * 6);
    expect(layout.edgeIndex.length / 2).toBe((map.weeks - 1) * 7 + map.weeks * 6);
  });

  it('centres X/Z on the origin with Y = height', () => {
    const xs = [], zs = [];
    for (let i = 0; i < vertexCount; i++) {
      xs.push(layout.surfacePositions[i * 3]!);
      expect(layout.surfacePositions[i * 3 + 1]).toBe(heights[i]);
      zs.push(layout.surfacePositions[i * 3 + 2]!);
    }
    expect(Math.min(...xs)).toBeCloseTo(-(map.weeks - 1) / 2);
    expect(Math.max(...xs)).toBeCloseTo((map.weeks - 1) / 2);
    expect(Math.min(...zs)).toBeCloseTo(-3);
    expect(Math.max(...zs)).toBeCloseTo(3);
  });

  it('winds every triangle so the normal faces +Y (on a flat grid)', () => {
    const flat = buildGridLayout(map, computeHeights(map, 0));
    for (let t = 0; t < flat.surfaceIndex.length; t += 3) {
      const n = triangleNormalY(flat.surfacePositions, flat.surfaceIndex[t]!, flat.surfaceIndex[t + 1]!, flat.surfaceIndex[t + 2]!);
      expect(n).toBeGreaterThan(0);
    }
  });

  it('maps UVs to u = week/(weeks-1), v = 1 - weekday/6', () => {
    expect(layout.surfaceUvs[0]).toBe(0);
    expect(layout.surfaceUvs[1]).toBe(1);
    const last = vertexCount - 1;
    expect(layout.surfaceUvs[last * 2]).toBe(1);
    expect(layout.surfaceUvs[last * 2 + 1]).toBe(0);
  });
});

describe('T03/T04 geometry with partial weeks and other lengths', () => {
  it.each(['year', 'full52', 'long54', 'singleWeek'] satisfies SamplePreset[])('%s satisfies the contract', (name) => {
    const map = buildHeightmap(loadSamplePreset(name));
    const heights = computeHeights(map, 3);
    const layout = buildGridLayout(map, heights);
    expectContract(map, heights, layout);
    expect(layout.width).toBe(map.weeks - 1);
  });

  it('omits faces of partial first/last weeks in the GitHub-shaped year', () => {
    const map = buildHeightmap(loadSamplePreset('year'));
    const full = (map.weeks - 1) * 6 * 2;
    const layout = buildGridLayout(map, computeHeights(map, 3));
    expect(layout.surfaceIndex.length / 3).toBeLessThan(full);
    expect(layout.pointPositions.length / 3).toBe(365);
  });

  it('handles a single week without dividing by zero (no faces, still edges/points)', () => {
    const map = buildHeightmap(loadSamplePreset('singleWeek'));
    const layout = buildGridLayout(map, computeHeights(map, 3));
    expect(layout.width).toBe(0);
    expect(Array.from(layout.surfaceUvs).every(Number.isFinite)).toBe(true);
    expect(layout.surfaceIndex.length).toBe(0);
    expect(layout.edgeIndex.length / 2).toBe(3);
    expect(layout.pointPositions.length / 3).toBe(4);
  });

  it('skips faces and edges that touch an interior missing day', () => {
    const cal = createSampleCalendar({ from: '2026-11-22', to: '2026-12-05' });
    cal.weeks[0]![3] = null;
    const map = buildHeightmap(cal);
    const layout = buildGridLayout(map, computeHeights(map, 3));
    expectContract(map, computeHeights(map, 3), layout);
    expect(layout.surfaceIndex.length / 3).toBe((6 - 2) * 2); // 2 of 6 quads touch the gap
    expect(Array.from(layout.surfaceIndex)).not.toContain(3);
  });
});

describe('ContributionGeometry height updates', () => {
  it('updates Y in place for surface, edges and points without touching counts', () => {
    const map = buildHeightmap(createSampleCalendar());
    const geo = new ContributionGeometry(map, computeHeights(map, 3));
    const counts = Array.from(map.counts);
    const surfacePositions = geo.surface.getAttribute('position');

    geo.setHeights(computeHeights(map, 0));
    expect(geo.surface.getAttribute('position')).toBe(surfacePositions); // no reallocation
    expect(geo.surface.boundingBox!.max.y).toBe(0);
    expect(geo.points.boundingBox!.max.y).toBe(0);
    expect(geo.edges.boundingBox!.max.y).toBe(0);

    geo.setHeights(computeHeights(map, 10));
    expect(geo.surface.boundingBox!.max.y).toBeCloseTo(10);
    expect(Array.from(map.counts)).toEqual(counts);

    const normal = geo.surface.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) expect(Number.isNaN(normal.getY(i))).toBe(false);
    geo.dispose();
  });
});
