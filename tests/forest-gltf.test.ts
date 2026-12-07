/// <reference types="node" />
import { readFile } from 'node:fs/promises';
import { InstancedMesh, Matrix4, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ABSOLUTE_CUTS, buildHeightmap, FOREST_DIMENSION_PRESETS, FOREST_PALETTE_PRESETS, PLANT_CATALOG, type PlantSpecies } from '../src/core';
import { cellX, cellZ, nearestObservedCell } from '../src/geometry/grid';
import { loadGltfPlantSet } from '../src/plants/gltf';
import { loadSamplePreset } from '../src/providers/mock';
import { ContributionScene } from '../src/viewer/ContributionScene';

async function readModel(file: string) {
  return Uint8Array.from(await readFile(new URL(`../public/models/kenney-nature/${file}`, import.meta.url))).buffer;
}

describe('external forest models', () => {
  it('loads every bundled GLB with normalized height and footprints', async () => {
    const assets = await loadGltfPlantSet(readModel);
    try {
      expect(assets.byteLength).toBe(122952);
      expect(Object.keys(assets.sources)).toHaveLength(10);
      for (const species of Object.keys(PLANT_CATALOG) as PlantSpecies[]) {
        const { radius } = PLANT_CATALOG[species];
        const parts = assets.sources[species].build(0);
        let minY = Infinity, maxY = -Infinity, maxRadius = 0;
        for (const part of parts) {
          const positions = part.geometry.getAttribute('position');
          for (let i = 0; i < positions.count; i++) {
            minY = Math.min(minY, positions.getY(i));
            maxY = Math.max(maxY, positions.getY(i));
            maxRadius = Math.max(maxRadius, Math.hypot(positions.getX(i), positions.getZ(i)));
          }
          expect(part.geometry.getAttribute('color').count).toBe(positions.count);
          part.geometry.dispose();
        }
        expect(minY).toBeCloseTo(0);
        expect(maxY).toBeCloseTo(1);
        expect(maxRadius).toBeCloseTo(radius);
      }
    } finally {
      assets.dispose();
    }
  });

  it('gives the tree species distinct foliage hues before the shared theme is applied', async () => {
    const assets = await loadGltfPlantSet(readModel);
    try {
      const trees = ['sapling', 'birch', 'oak', 'pine', 'fir', 'autumn-tree'] as const;
      const palette = trees.map((species) => {
        const parts = assets.sources[species].build(0);
        const foliage = parts.find((part) => part.material === 'foliage')!;
        const colors = foliage.geometry.getAttribute('color');
        const average = new Vector3();
        for (let i = 0; i < colors.count; i++) {
          average.x += colors.getX(i) / colors.count;
          average.y += colors.getY(i) / colors.count;
          average.z += colors.getZ(i) / colors.count;
        }
        parts.forEach((part) => part.geometry.dispose());
        return average;
      });
      expect(new Set(palette.map((color) => color.toArray().map((channel) => channel.toFixed(2)).join(','))).size)
        .toBe(trees.length);
      expect(palette[4]!.z).toBeGreaterThan(palette[3]!.z);
      expect(palette[5]!.x).toBeGreaterThan(palette[5]!.y);
    } finally {
      assets.dispose();
    }
  });

  it('keeps the camera bounds, dated plants and positions when switching models', async () => {
    const assets = await loadGltfPlantSet(readModel);
    const scene = new ContributionScene({ mode: 'forest' });
    try {
      scene.setData(loadSamplePreset('forest-review'));
      const bounds = scene.getBounds();
      const snapshot = () => {
        const byDate = new Map<string, { count: number; position: number[] | null }>();
        scene.root.traverse((obj) => {
          if (!(obj instanceof InstancedMesh)) return;
          for (let i = 0; i < obj.count; i++) {
            const hit = scene.resolvePlantHit({ object: obj, instanceId: i, point: new Vector3(), distance: 0 });
            if (hit) byDate.set(hit.date, { count: hit.count, position: scene.cellPosition(hit.week, hit.weekday) });
          }
        });
        return byDate;
      };
      const before = snapshot();
      expect(before.size).toBeGreaterThan(100);
      scene.setPlantSources(assets.sources);
      expect(snapshot()).toEqual(before);
      expect(scene.getBounds()).toEqual(bounds);
      const environment = scene.root.getObjectByName('forest-environment')!;
      environment.traverse((obj) => {
        if (obj instanceof Mesh) expect(scene.resolvePlantHit({ object: obj, instanceId: 0, point: new Vector3(), distance: 0 })).toBeNull();
      });
    } finally {
      scene.dispose();
      assets.dispose();
    }
  });

  it('adds more and taller plants by count, with flowers only on days with two or three contributions', async () => {
    const assets = await loadGltfPlantSet(readModel);
    const scene = new ContributionScene({ mode: 'forest', mapping: { mode: 'absolute', cuts: ABSOLUTE_CUTS } }, { weekSpacing: 0.4, daySpacing: 1 });
    try {
      scene.setPlantSources(assets.sources);
      const calendar = loadSamplePreset('zero');
      const days = calendar.weeks[24]!;
      days[1]!.count = 1;
      days[2]!.count = 2;
      days[3]!.count = 3;
      days[5] = null;
      const map = buildHeightmap(calendar);
      scene.setData(calendar);
      function inspectGrass(density: number) {
        const forest = { ...FOREST_DIMENSION_PRESETS.dense, grassDensity: density };
        scene.setOptions({ forest });
        const spacing = { x: 0.4 * forest.cellSpacing, z: forest.cellSpacing };
        const matrix = new Matrix4();
        const position = new Vector3();
        const counts = [0, 0, 0, 0];
        const flowers = [0, 0, 0, 0];
        const heights = [0, 0, 0, 0];
        let spills = 0;
        for (const child of scene.root.children[0]!.children) {
          if (!(child instanceof InstancedMesh) || !child.name.endsWith('-foliage')) continue;
          const positions = child.geometry.getAttribute('position');
          for (let i = 0; i < child.count; i++) {
            const plant = scene.resolvePlantHit({ object: child, instanceId: i, point: new Vector3(), distance: 0 })!;
            expect(plant).toMatchObject(days[plant.weekday]!);
            child.getMatrixAt(i, matrix);
            counts[plant.count] = counts[plant.count]! + 1;
            if (plant.plantSpecies === 'wildflower') flowers[plant.count] = flowers[plant.count]! + 1;
            heights[plant.count] = Math.max(heights[plant.count]!, matrix.elements[5]!);
            for (let vertex = 0; vertex < positions.count; vertex++) {
              position.fromBufferAttribute(positions, vertex).applyMatrix4(matrix);
              const cell = nearestObservedCell(map, position.x, position.z, spacing);
              if (cell?.week !== plant.week || cell.weekday !== plant.weekday) spills++;
            }
          }
        }
        expect(spills).toBe(0);
        return { counts, flowers, heights };
      }
      const sparse = inspectGrass(1);
      const dense = inspectGrass(2);
      expect(sparse.counts).toEqual([0, 5, 7, 9]);
      expect(dense.counts).toEqual([0, 10, 12, 13]);
      expect(sparse.flowers).toEqual([0, 0, 1, 2]);
      expect(dense.flowers).toEqual(sparse.flowers);
      expect(dense.heights).toEqual(sparse.heights);
      expect(sparse.heights[1]).toBeLessThan(sparse.heights[2]!);
      expect(sparse.heights[2]).toBeLessThan(sparse.heights[3]!);
    } finally {
      scene.dispose();
      assets.dispose();
    }
  });

  it('renders a newly selected mid-layer species without changing its original date and count', async () => {
    const assets = await loadGltfPlantSet(readModel);
    const scene = new ContributionScene({ mode: 'forest', mapping: { mode: 'absolute', cuts: ABSOLUTE_CUTS } });
    try {
      const calendar = loadSamplePreset('zero');
      const day = calendar.weeks[22]![3]!;
      day.count = 6;
      scene.setPlantSources(assets.sources);
      scene.setData(calendar);
      const original = scene.root.children[0]!.children.find((child) => child.name.startsWith('fern-'))!;
      const hit = (object: typeof original) => scene.resolvePlantHit({ object, instanceId: 0, point: new Vector3(), distance: 0 });
      const before = hit(original)!;
      scene.setOptions({ forestPalette: { ...FOREST_PALETTE_PRESETS.original, fern: ['shrub'] } });
      const newMesh = scene.root.children[0]!.children.find((child) => child.name.startsWith('shrub-'))!;
      expect(hit(newMesh)).toMatchObject({
        plantSpecies: 'shrub', date: day.date, count: 6, plantHeight: before.plantHeight, x: before.x, z: before.z,
      });
      expect(hit(original)).toBeNull();
    } finally {
      scene.dispose();
      assets.dispose();
    }
  });

  it('picks observed zero ground and keeps density-driven greenery out of zero and missing cells', async () => {
    const assets = await loadGltfPlantSet(readModel);
    const spacing = { x: 0.4, z: 1 };
    const scene = new ContributionScene({ mode: 'forest' }, { weekSpacing: spacing.x, daySpacing: spacing.z });
    try {
      const calendar = loadSamplePreset('low');
      const week = 24;
      const zero = calendar.weeks[week]!.findIndex((day) => day?.count === 0);
      const missing = calendar.weeks[week]!.findIndex((day, i) => day && i !== zero);
      calendar.weeks[week]![missing] = null;
      const map = buildHeightmap(calendar);
      scene.setPlantSources(assets.sources);
      scene.setData(calendar);
      for (const density of [0.5, 2]) {
        const forest = { ...FOREST_DIMENSION_PRESETS.dense, grassDensity: density };
        scene.setOptions({ forest });
        const world = { x: spacing.x * forest.cellSpacing, z: spacing.z * forest.cellSpacing };
        scene.root.updateMatrixWorld(true);
        const ground = scene.root.getObjectByName('forest-soil')!;
        function groundHit(day: number) {
          const origin = new Vector3(cellX(week, map.weeks, world), 10, cellZ(day, map.days, world));
          return new Raycaster(origin, new Vector3(0, -1, 0)).intersectObject(ground)[0]!;
        }
        expect(scene.resolveGroundHit(groundHit(zero))).toMatchObject({ count: 0, date: calendar.weeks[week]![zero]!.date });
        expect(scene.cellPosition(week, zero)).not.toBeNull();
        expect(scene.resolveGroundHit(groundHit(missing))).toBeNull();
        expect(scene.cellPosition(week, missing)).toBeNull();
        const matrix = new Matrix4();
        const position = new Vector3();
        scene.root.traverse((obj) => {
          if (!(obj instanceof InstancedMesh) || !obj.name.startsWith('influence-')) return;
          const vertices = obj.geometry.getAttribute('position');
          let spills = 0;
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, matrix);
            for (let v = 0; v < vertices.count; v++) {
              position.fromBufferAttribute(vertices, v).applyMatrix4(matrix);
              const cell = nearestObservedCell(map, position.x, position.z, world);
              if (!cell || map.counts[cell.week * map.days + cell.weekday]! === 0) spills++;
            }
          }
          expect(spills).toBe(0);
        });
      }
    } finally {
      scene.dispose();
      assets.dispose();
    }
  });
});
