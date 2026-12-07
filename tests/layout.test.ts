import { describe, expect, it } from 'vitest';
import type { Material, Mesh } from 'three';
import {
  assertLayout,
  buildHeightmap,
  computeHeights,
  DEFAULT_LAYOUT,
  layoutExtent,
  layoutForPreset,
  matchLayoutPreset,
  type LayoutOptions,
} from '../src/core';
import { buildDenseLayout } from '../src/geometry/dense';
import { buildGridLayout, nearestObservedCell } from '../src/geometry/grid';
import { createSampleCalendar, loadSamplePreset } from '../src/providers/mock';
import { imageUvTransform } from '../src/renderers/imageFit';
import { ContributionScene } from '../src/viewer/ContributionScene';

const track = (t: { addEventListener(type: 'dispose', fn: () => void): void }) => {
  const s = { disposed: 0 };
  t.addEventListener('dispose', () => s.disposed++);
  return s;
};

describe('layout contract', () => {
  it('validates ranges', () => {
    expect(() => assertLayout(DEFAULT_LAYOUT)).not.toThrow();
    for (const bad of [
      { weekSpacing: 0.2, daySpacing: 1 },
      { weekSpacing: 2.5, daySpacing: 1 },
      { weekSpacing: 1, daySpacing: 0.4 },
      { weekSpacing: Number.NaN, daySpacing: 1 },
    ]) {
      expect(() => assertLayout(bad)).toThrow(RangeError);
    }
  });

  it('builds presets from the actual number of weeks', () => {
    expect(layoutForPreset('original', 53)).toEqual({ weekSpacing: 1, daySpacing: 1 });
    expect(layoutForPreset('compact', 53)).toEqual({ weekSpacing: 0.5, daySpacing: 1 });
    // 53 weeks: depth 6 × 2 = 12, week spacing 12 / 52 → clamped to the 0.25 minimum → 13 × 12
    const square = layoutForPreset('square', 53);
    expect(square).toEqual({ weekSpacing: 0.25, daySpacing: 2 });
    expect(layoutExtent(square, 53)).toEqual({ width: 13, depth: 12 });
    // Fewer weeks get a truly square layout.
    const short = layoutForPreset('square', 13);
    expect(layoutExtent(short, 13).width).toBeCloseTo(12);
    expect(layoutForPreset('square', 1)).toEqual({ weekSpacing: 1, daySpacing: 2 });
  });

  it('recognises presets and otherwise reports custom', () => {
    expect(matchLayoutPreset({ weekSpacing: 1, daySpacing: 1 }, 53)).toBe('original');
    expect(matchLayoutPreset({ weekSpacing: 0.25, daySpacing: 2 }, 53)).toBe('square');
    expect(matchLayoutPreset({ weekSpacing: 0.7, daySpacing: 1.3 }, 53)).toBe('custom');
  });
});

describe('Q05 spacing keeps every day, its order, height and UV', () => {
  const map = buildHeightmap(createSampleCalendar());
  const heights = computeHeights(map, 3);
  const base = buildGridLayout(map, heights);
  const spaced = buildGridLayout(map, heights, { x: 0.25, z: 2 });

  it('scales only X and Z positions', () => {
    for (let i = 0; i < map.weeks * 7; i++) {
      expect(spaced.surfacePositions[i * 3]).toBeCloseTo(base.surfacePositions[i * 3]! * 0.25);
      expect(spaced.surfacePositions[i * 3 + 1]).toBe(base.surfacePositions[i * 3 + 1]);
      expect(spaced.surfacePositions[i * 3 + 2]).toBeCloseTo(base.surfacePositions[i * 3 + 2]! * 2);
    }
    expect(Array.from(spaced.surfaceUvs)).toEqual(Array.from(base.surfaceUvs));
    expect(Array.from(spaced.surfaceIndex)).toEqual(Array.from(base.surfaceIndex));
    expect(Array.from(spaced.pointCells)).toEqual(Array.from(base.pointCells));
    expect(spaced.width).toBeCloseTo((map.weeks - 1) * 0.25);
    expect(spaced.depth).toBeCloseTo(12);
  });

  it('keeps the interpolated surface aligned with the spaced grid', () => {
    const dense = buildDenseLayout(map, 4, { x: 0.25, z: 2 });
    const last = dense.cols * dense.rows - 1;
    expect(dense.positions[0]).toBeCloseTo(spaced.surfacePositions[0]!);
    expect(dense.positions[last * 3]).toBeCloseTo(spaced.surfacePositions[(map.weeks * 7 - 1) * 3]!);
    expect(dense.positions[last * 3 + 2]).toBeCloseTo(spaced.surfacePositions[(map.weeks * 7 - 1) * 3 + 2]!);
  });

  it('maps every spaced vertex back to its own day', () => {
    for (let i = 0; i < map.weeks * 7; i++) {
      const cell = nearestObservedCell(map, spaced.surfacePositions[i * 3]!, spaced.surfacePositions[i * 3 + 2]!, { x: 0.25, z: 2 });
      if (map.observed[i]) expect(cell).toEqual({ week: Math.floor(i / 7), weekday: i % 7 });
      else expect(cell).toBeNull();
    }
  });

  it('image fit follows the new aspect ratio', () => {
    const wide = imageUvTransform('cover', 1000, 1000, 32, base.width / base.depth);
    const square = imageUvTransform('cover', 1000, 1000, 32, spaced.width / spaced.depth);
    expect(square.repeatY).toBeGreaterThan(wide.repeatY); // less vertical crop when the surface is squarer
  });
});

describe('ContributionScene.setLayout', () => {
  const layout: LayoutOptions = { weekSpacing: 0.5, daySpacing: 1.5 };

  it('rebuilds geometry and renderer once, keeping data, heights and the user image', () => {
    const scene = new ContributionScene({ mode: 'image', heightScale: 4 });
    scene.setData(createSampleCalendar());
    scene.setImage({ source: { width: 68, height: 68 }, width: 4, height: 4, pad: 32 });
    const image = track(scene.imageTexture!);
    const old = [scene.contributionGeometry!.surface, scene.contributionGeometry!.edges, scene.contributionGeometry!.points].map(track);
    const material = track((scene.root.children[0] as Mesh).material as Material);
    const counts = Array.from(scene.heightmap!.counts);
    const peak = counts.indexOf(scene.heightmap!.maxCount);
    const before = scene.cellPosition(Math.floor(peak / 7), peak % 7)!;

    expect(scene.setLayout(layout)).toBe(true);
    expect(old.every((g) => g.disposed === 1)).toBe(true);
    expect(material.disposed).toBe(1);
    expect(image.disposed).toBe(0);
    expect(scene.imageTexture).not.toBeNull();
    expect(Array.from(scene.heightmap!.counts)).toEqual(counts);
    const after = scene.cellPosition(Math.floor(peak / 7), peak % 7)!;
    expect(after[0]).toBeCloseTo(before[0] * 0.5);
    expect(after[1]).toBeCloseTo(before[1]); // same height
    expect(after[2]).toBeCloseTo(before[2] * 1.5);
    expect(scene.getBounds()!.width).toBeCloseTo((scene.heightmap!.weeks - 1) * 0.5);
    expect(scene.root.children).toHaveLength(1);
    expect((scene.root.children[0] as Mesh).geometry).toBe(scene.contributionGeometry!.surface);
  });

  it('keeps the layout across new data and smoothing changes', () => {
    const scene = new ContributionScene({}, layout);
    scene.setData(loadSamplePreset('long54'));
    expect(scene.contributionGeometry!.spacing).toEqual({ x: 0.5, z: 1.5 });
    scene.setOptions({ smoothing: 0.5 });
    expect(scene.getBounds()!.width).toBeCloseTo(53 * 0.5);
    scene.setData(loadSamplePreset('year'));
    expect(scene.getLayout()).toEqual(layout);
  });

  it('ignores an unchanged layout and rejects an invalid one without changing anything', () => {
    const scene = new ContributionScene();
    scene.setData(createSampleCalendar());
    const geometry = scene.contributionGeometry;
    expect(scene.setLayout({ ...DEFAULT_LAYOUT })).toBe(false);
    expect(() => scene.setLayout({ weekSpacing: 9, daySpacing: 1 })).toThrow(RangeError);
    expect(scene.contributionGeometry).toBe(geometry);
    expect(scene.getLayout()).toEqual(DEFAULT_LAYOUT);
  });

  it('accepts a layout before any data and uses it for the first geometry', () => {
    const scene = new ContributionScene();
    expect(scene.setLayout(layout)).toBe(false); // nothing to rebuild yet
    scene.setData(createSampleCalendar());
    expect(scene.contributionGeometry!.spacing).toEqual({ x: 0.5, z: 1.5 });
  });
});
