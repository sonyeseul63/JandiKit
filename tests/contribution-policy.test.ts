import { describe, expect, it } from 'vitest';
import { Color, InstancedMesh, Vector3 } from 'three';
import {
  ABSOLUTE_CUTS, sanitizeMapping, applyForestColorTheme, forestThemeId, FOREST_COLOR_THEMES, FOREST_DIMENSION_PRESETS, buildHeightmap, contributionCuts, contributionGrowth, levelFor, validCustomCuts,
} from '../src/core';
import { placeForest } from '../src/placement/forest';
import { loadSamplePreset } from '../src/providers/mock';
import { parseContributionsResponse } from '../src/providers/github';
import { ContributionScene } from '../src/viewer/ContributionScene';
import { comparisonCamera, forestAnimationCameras } from '../src/viewer/forestCamera';
import { defaultSettings } from '../src/studio/settings';
import { DEFAULT_DESIGN_OUTPUT, parseRenderDesign, type RenderDesign } from '../src/studio/design';
import { encodeGif } from '../src/exporter/gif';

describe('contribution mapping and growth policy', () => {
  it('keeps the legacy Absolute thresholds and validates exhaustive Custom intervals', () => {
    expect([0, 1, 3, 4, 9, 10, 19, 20, 500].map((count) => levelFor(count, ABSOLUTE_CUTS)))
      .toEqual([0, 1, 1, 2, 2, 3, 3, 4, 4]);
    for (const cuts of [[0, 4, 8], [1, 1, 8], [2, 1, 8], [1, 3], [1, 2.5, 8]]) {
      expect(validCustomCuts(cuts)).toBe(false);
    }
    expect(validCustomCuts([1, 2, 4])).toBe(true);
    expect(levelFor(3, contributionCuts([], { mode: 'custom', cuts: [1, 2, 4] }))).toBe(3);
    const scene = new ContributionScene();
    expect(() => scene.setOptions({ mapping: { mode: 'custom', cuts: [5, 2, 4] } })).toThrow();
    expect(scene.getOptions().mapping.mode).toBe('absolute');
    expect(sanitizeMapping(undefined).mode).toBe('absolute');
    expect(sanitizeMapping({ mode: 'adaptive' }).mode).toBe('adaptive');
    scene.dispose();
  });

  it('uses positive quantiles, treats ties alike and tolerates outliers without fabricating levels', () => {
    const adaptive = { mode: 'adaptive', cuts: ABSOLUTE_CUTS } as const;
    expect(contributionCuts([0, 0, 0], adaptive)).toEqual([0, 0, 0]);
    expect(contributionCuts([0, 1, 1, 1, 1], adaptive)).toEqual([1, 1, 1]);
    const population = [0, 12, 12, 15, 16, 17, 20, 26, 100];
    const cuts = contributionCuts(population, adaptive);
    expect(cuts).toEqual([12, 16, 20]);
    expect(contributionCuts([...population, 500], adaptive)).toEqual([15, 17, 26]);
    expect(contributionCuts([...population.slice(0, -1), 500], adaptive)).toEqual(cuts);
    expect(levelFor(12, cuts)).toBe(1);
    expect(levelFor(0, cuts)).toBe(0);
    expect(levelFor(500, cuts)).toBe(4);
  });

  it('grows strictly through 500 and beyond 40 while increments diminish', () => {
    const counts = [0, 1, 3, 4, 9, 10, 19, 20, 40, 80, 100, 200, 500];
    const sizes = counts.map((n) => contributionGrowth(n));
    for (let i = 1; i < sizes.length; i++) {
      expect(sizes[i]!.height).toBeGreaterThan(sizes[i - 1]!.height);
      expect(sizes[i]!.width).toBeGreaterThan(sizes[i - 1]!.width);
    }
    const h = (n: number) => contributionGrowth(n).height;
    expect(h(40) - h(20)).toBeGreaterThan(h(60) - h(40));
    expect(h(500)).toBeLessThan(2.4);
  });

  it('leaves dates and heights intact during stem avoidance and reproduces all placements', () => {
    const calendar = loadSamplePreset('zero');
    calendar.weeks[24]![2]!.count = 500;
    calendar.weeks[25]![2]!.count = 500;
    const map = buildHeightmap(calendar);
    const spacing = { x: 0.25, z: 1 };
    const mapping = { mode: 'absolute', cuts: ABSOLUTE_CUTS } as const;
    const dimensions = { ...FOREST_DIMENSION_PRESETS.existing, cellSpacing: 0.5 };
    const cellWidth = spacing.x * dimensions.cellSpacing;
    const place = () => placeForest(map, spacing, 12345, dimensions, undefined, mapping);
    const plants = place();
    expect(place()).toEqual(plants);
    expect(plants[1]!.renderX - plants[0]!.renderX).toBeGreaterThan(cellWidth);
    for (const p of plants) {
      expect(Math.abs(p.renderX - p.x)).toBeLessThanOrEqual(cellWidth * 0.22 + 1e-8);
      expect(p.plantHeight).toBe(contributionGrowth(500).height);
      expect(map.dates[p.week * 7 + p.weekday]).toBe(p.date);
    }
  });

  it('retains API color and level in Original and reuses the same calendar on mode switches', () => {
    const { calendar } = parseContributionsResponse({ data: { user: { login: 'local-user',
      contributionsCollection: { contributionCalendar: { weeks: [{ contributionDays: [
        { date: '2026-12-02', weekday: 3, contributionCount: 5, color: '#123456', contributionLevel: 'THIRD_QUARTILE' },
      ] }] } },
    } } }, 'local-user');
    const scene = new ContributionScene({ mode: 'original' });
    scene.setData(calendar);
    const map = scene.heightmap;
    expect(map?.sourceLevels[3]).toBe(3);
    const mesh = scene.root.children[0] as InstancedMesh;
    const color = new Color();
    mesh.getColorAt(0, color);
    expect(color.getHexString()).toBe('123456');
    expect(scene.resolveGroundHit({ object: mesh, distance: 0, instanceId: 0, point: new Vector3() }))
      .toMatchObject({ date: '2026-12-02', count: 5 });
    scene.setOptions({ mode: 'forest' });
    expect(scene.heightmap).toBe(map);
    scene.setOptions({ mode: 'original' });
    expect(scene.heightmap).toBe(map);
    scene.dispose();
  });
});

describe('design and export policy', () => {
  it('applies coordinated colors while retaining the flower color and finish', () => {
    const options = defaultSettings().options;
    const flower = { tint: '#dab4ce', roughness: 0.41 };
    const custom = { ...options, plantFinish: 0.52, groundPlantAppearance: { ...options.groundPlantAppearance, flower } };
    const theme = FOREST_COLOR_THEMES[2]!;
    const updated = { ...custom, ...applyForestColorTheme(custom, theme) };
    expect(forestThemeId(updated)).toBe('autumn');
    expect(updated.treeLeafTint).toBe(theme.leaf);
    expect(updated.groundPlantAppearance.shrub.tint).toBe(theme.shrub);
    expect(updated.groundPlantAppearance.flower).toEqual(flower);
    expect(updated.plantFinish).toBe(0.52);
  });

  it('round-trips version, color, layout, mapping, growth, seed, camera and output', () => {
    const studio = defaultSettings();
    Object.assign(studio.options, {
      mode: 'forest', mapping: { mode: 'custom', cuts: [2, 7, 14] },
      growthHalf: 31, seed: 257, forestFloor: false, lightScale: 1.3, soilColor: '#654534', treeLeafTint: '#89b76c', treeBarkTint: '#9e8568', treeRoughness: 0.51, plantFinish: 0.59,
    });
    studio.options.groundPlantAppearance = {
      grass: { tint: '#95c574', roughness: 0.8 }, flower: { tint: '#ffdd80', roughness: 0.41 },
      shrub: { tint: '#52a580', roughness: 0.71 },
    };
    const design: RenderDesign = {
      schemaVersion: 1, rendererVersion: 'forest-policy-v1', growthVersion: 'soft-v1',
      forestModel: 'kenney', studio, camera: { position: [15, 9, 11], target: [1, 0, 0] },
      output: { ...DEFAULT_DESIGN_OUTPUT, format: 'gif', motion: 'swing', width: 640, height: 267 },
    };
    expect(parseRenderDesign(JSON.parse(JSON.stringify(design)))).toEqual(design);
    expect(() => parseRenderDesign({ ...design, schemaVersion: 2 })).toThrow('Unsupported');
  });

  it('fits the bounds in every GIF angle and all three PNG ratios', () => {
    const bounds = { width: 52, depth: 10, height: 4.2, minY: -0.67 };
    const cameras = [
      ...[400, 500, 600].map((h) => comparisonCamera(bounds, 'readme', 1200, h).camera),
      ...forestAnimationCameras(bounds, 'orbit', 48, 640, 267),
      ...forestAnimationCameras(bounds, 'swing', 48, 640, 267),
    ];
    for (const camera of cameras) for (const x of [-26, 26]) for (const z of [-5, 5]) for (const y of [-0.67, 4.2]) {
      const point = new Vector3(x, y, z).project(camera);
      expect(Math.max(Math.abs(point.x), Math.abs(point.y), Math.abs(point.z))).toBeLessThan(1);
    }
    const encoded = encodeGif([new Uint8Array(4), Uint8Array.of(0, 225, 0, 255)], 1, 1, 12);
    expect(String.fromCharCode(...encoded.slice(0, 6))).toBe('GIF89a');
    expect(encoded.at(-1)).toBe(0x3b);
  });
});
